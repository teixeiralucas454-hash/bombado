// Funções do telemóvel na app Android: lembretes com notificações e partilha de ficheiros.
import { DAYS_PT } from './days';

/** Notificações semanais nos dias de treino, à hora escolhida (mesmo com a app fechada). */
export async function scheduleReminders(days: number[], hour: number) {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  const perm = await LocalNotifications.requestPermissions();
  if (perm.display !== 'granted') return false;
  // Só os lembretes de treino (ids 100 a 106): o resumo e o aviso de dormir ficam.
  await LocalNotifications.cancel({ notifications: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ id: 100 + d })) });
  await LocalNotifications.schedule({
    notifications: days.map((d) => ({
      id: 100 + d,
      title: 'Hora de treinar 💪',
      body: `${DAYS_PT[d]}: o treino de hoje está pronto. Um toque e a câmara conta por ti.`,
      // weekday do Capacitor: 1 = domingo … 7 = sábado
      schedule: { on: { weekday: d + 1, hour, minute: 0 }, allowWhileIdle: true },
    })),
  });
  return true;
}

export async function cancelReminders() {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  await LocalNotifications.cancel({ notifications: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ id: 100 + d })) });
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

/** Notificação única num momento (substitui a anterior com o mesmo id). Não pede permissão: só usa se já houver. */
export async function notifyAt(id: number, title: string, body: string, at: Date) {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  if ((await LocalNotifications.checkPermissions()).display !== 'granted') return;
  await LocalNotifications.cancel({ notifications: [{ id }] });
  if (at.getTime() <= Date.now()) return;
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
