// Funções do telemóvel na app Android: lembretes com notificações e partilha de ficheiros.
import { DAYS_PT } from './days';

/** Notificações semanais nos dias de treino, à hora escolhida (mesmo com a app fechada). */
export async function scheduleReminders(days: number[], hour: number) {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  const perm = await LocalNotifications.requestPermissions();
  if (perm.display !== 'granted') return false;
  const pending = await LocalNotifications.getPending();
  if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
  await LocalNotifications.schedule({
    notifications: days.map((d) => ({
      id: 100 + d,
      title: 'Hora de treinar 💪',
      body: `${DAYS_PT[d]}: o boss da semana está à tua espera, e cada rep vale 1 min de reels.`,
      // weekday do Capacitor: 1 = domingo … 7 = sábado
      schedule: { on: { weekday: d + 1, hour, minute: 0 }, allowWhileIdle: true },
    })),
  });
  return true;
}

export async function cancelReminders() {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  const pending = await LocalNotifications.getPending();
  if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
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
