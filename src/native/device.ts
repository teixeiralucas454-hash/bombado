// Funções do telemóvel na app Android: lembretes com notificações e partilha de ficheiros.

/** Pede licença para avisar. Só quando ele liga um lembrete. */
export async function askNotify() {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  return (await LocalNotifications.requestPermissions()).display === 'granted';
}

const TRAIN = Array.from({ length: 21 }, (_, i) => ({ id: 100 + i }));
/** Os lembretes semanais das versões até à 2.8 (ids 100 a 106) ainda estão marcados? */
export async function hadReminders() {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  return (await LocalNotifications.getPending()).notifications.some((n) => n.id >= 100 && n.id <= 106);
}
/** Troca todos os avisos de treino pelos da lista. */
export async function setReminders(list: { at: Date; body: string }[]) {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  await LocalNotifications.cancel({ notifications: TRAIN });
  if (!list.length) return true;
  if ((await LocalNotifications.checkPermissions()).display !== 'granted') return false;
  await LocalNotifications.schedule({ notifications: list.slice(0, 21).map((r, i) => ({ id: 100 + i, title: 'Hora de treinar', body: r.body, schedule: { at: r.at, allowWhileIdle: true } })) });
  return true;
}

/** Partilha um ficheiro (cópia de segurança, imagem do treino) pelo menu do Android. */
export async function shareNative(file: File) {
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
  const data = await new Promise<string>((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1] ?? '');
    r.onerror = () => ko(r.error);
    r.readAsDataURL(file);
  });
  const { uri } = await Filesystem.writeFile({ path: file.name, data, directory: Directory.Cache });
  await Share.share({ files: [uri] }).catch(() => {});
}

/** Notificação única num momento (substitui a anterior com o mesmo id). Sem data, só a cancela. Não pede permissão: só usa se já houver. */
export async function notifyAt(id: number, title: string, body: string, at: Date | null) {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  if ((await LocalNotifications.checkPermissions()).display !== 'granted') return;
  await LocalNotifications.cancel({ notifications: [{ id }] });
  if (!at || at.getTime() <= Date.now()) return;
  await LocalNotifications.schedule({ notifications: [{ id, title, body, schedule: { at, allowWhileIdle: true } }] });
}

/** Lembrete diário à mesma hora (ex.: 30 min antes de deitar). minutes = -1 cancela. */
export async function notifyDaily(id: number, title: string, body: string, minutes: number) {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  await LocalNotifications.cancel({ notifications: [{ id }] });
  if (minutes < 0) return;
  if ((await LocalNotifications.requestPermissions()).display !== 'granted') return;
  const m = (minutes + 1440) % 1440;
  await LocalNotifications.schedule({
    notifications: [{ id, title, body, schedule: { on: { hour: Math.floor(m / 60), minute: m % 60 }, allowWhileIdle: true } }],
  });
}
