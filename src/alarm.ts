import { Capacitor, registerPlugin } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { hhmm } from './model'

// Rappels du prochain biberon : une notification par rappel (15, 10, 5 min avant, à l'heure…).
// Chaque nouveau biberon annule tous les rappels en attente et reprogramme la série.
interface BottleAlarmPlugin {
  schedule(o: { at: number; title: string; body: string }): Promise<void>
  cancel(): Promise<void>
  setSound(o: { on: boolean; volume: number }): Promise<void>
  stop(): Promise<void>
  status(): Promise<{ ringing: boolean }>
  test(o: { in: number }): Promise<void>
  requestNotifications(): Promise<Diagnosis>
  diagnose(): Promise<Diagnosis>
  openSettings(o: { what: SettingKey }): Promise<void>
}
export type SettingKey = 'notifications' | 'exact' | 'battery' | 'fullScreen' | 'app'
export interface Diagnosis {
  sdk: number
  maker: string
  notifications: boolean
  alarmChannel: boolean
  reminderChannel: boolean
  exact: boolean
  battery: boolean
  fullScreen: boolean
  nextAlarm: number
}
// Module natif Android : vraie alarme (flux « alarme », en boucle), pour réveiller la nuit.
const BottleAlarm = registerPlugin<BottleAlarmPlugin>('BottleAlarm')

const BASE_ID = 1001
const MAX = 6
const CHANNEL = 'biberon'
const CHANNEL_MUTE = 'biberon_muet' // rappels en vibreur seul (canal créé côté Android)
let webTimers: ReturnType<typeof setTimeout>[] = []
let webRinging = false
const ringListeners = new Set<() => void>()
let ready: Promise<boolean> | null = null
let lastKey = ''
let lastFeedAt: number | null | undefined // heure du prochain biberon au dernier calcul (undefined = pas encore calculé)

const init = (): Promise<boolean> => {
  ready ??= (async () => {
    if (!Capacitor.isNativePlatform()) {
      if (!('Notification' in window)) return false
      if (Notification.permission === 'default') await Notification.requestPermission()
      return Notification.permission === 'granted'
    }
    // Autorisation des notifications (Android 13+) demandée par le module natif, puis par le plugin.
    await BottleAlarm.requestNotifications().catch(() => null)
    let perm = await LocalNotifications.checkPermissions()
    if (perm.display !== 'granted') perm = await LocalNotifications.requestPermissions()
    if (perm.display !== 'granted') {
      ready = null // redemander à la prochaine occasion (après réglage dans Android)
      return false
    }
    await LocalNotifications.createChannel({
      id: CHANNEL,
      name: 'Prochain biberon',
      description: 'Rappels avant le prochain biberon',
      importance: 5,
      visibility: 1,
      vibration: true,
    })
    return true
  })()
  return ready
}

export interface Reminder {
  id: number
  at: Date
  title: string
  body: string
}

/** Liste des notifications à programmer : uniquement les rappels encore à venir. */
export const planReminders = (feedAt: Date | null, reminders: number[], babyName: string, now: Date): Reminder[] => {
  if (!feedAt) return []
  const who = babyName ? `Biberon de ${babyName}` : 'Biberon'
  return reminders
    .slice(0, MAX)
    .map((min, i) => ({
      id: BASE_ID + i,
      at: new Date(feedAt.getTime() - min * 60000),
      title: min > 0 ? `${who} dans ${min} min` : `${who} : c’est l’heure`,
      body: `Prévu à ${hhmm(feedAt)}`,
    }))
    .filter((r) => r.at.getTime() > now.getTime() + 1000)
}

/** Heure de l'alarme sonore : biberon − temps de préparation. null si déjà passée. */
export const planAlarm = (feedAt: Date | null, prepMin: number, now: Date): Date | null => {
  if (!feedAt) return null
  const at = new Date(feedAt.getTime() - Math.max(0, prepMin) * 60000)
  return at.getTime() > now.getTime() + 1000 ? at : null
}

export const alarmRinging = async (): Promise<boolean> => {
  if (!Capacitor.isNativePlatform()) return webRinging
  return BottleAlarm.status().then((r) => r.ringing, () => false)
}
export const stopAlarm = async (): Promise<void> => {
  webRinging = false
  if (Capacitor.isNativePlatform()) await BottleAlarm.stop().catch(() => {})
  ringListeners.forEach((l) => l())
}
export const onRinging = (l: () => void) => {
  ringListeners.add(l)
  return () => void ringListeners.delete(l)
}

export const scheduleAlarm = async (feedAt: Date | null, reminders: number[], prepMin: number, babyName: string, sound = true, volume = 100): Promise<void> => {
  const key = `${feedAt?.getTime() ?? ''}|${reminders.join(',')}|${prepMin}|${babyName}|${sound}|${volume}`
  if (key === lastKey) return
  lastKey = key
  // Un nouveau biberon a été enregistré (ici ou sur l'autre téléphone) : l'alarme qui sonne n'a plus lieu d'être.
  const feedMs = feedAt?.getTime() ?? null
  const newFeed = lastFeedAt !== undefined && feedMs !== lastFeedAt && feedMs != null && (lastFeedAt == null || feedMs > lastFeedAt)
  lastFeedAt = feedMs
  if (newFeed) await stopAlarm()
  const ok = await init().catch(() => false)
  const now = new Date()
  const plan = planReminders(feedAt, reminders, babyName, now)
  const alarmAt = planAlarm(feedAt, prepMin, now)
  const who = babyName ? `Biberon de ${babyName}` : 'Biberon'
  const title = `${who} : à préparer`
  const body = feedAt ? `Prévu à ${hhmm(feedAt)}` : ''

  if (!Capacitor.isNativePlatform()) {
    webTimers.forEach(clearTimeout)
    webRinging = false
    webTimers = ok ? plan.map((r) => setTimeout(() => new Notification(r.title, { body: r.body }), r.at.getTime() - Date.now())) : []
    if (alarmAt)
      webTimers.push(
        setTimeout(() => {
          webRinging = true
          ringListeners.forEach((l) => l())
          if (ok) new Notification(title, { body })
        }, alarmAt.getTime() - Date.now()),
      )
    ringListeners.forEach((l) => l())
    return
  }
  // L'alarme ne dépend pas de l'autorisation des notifications.
  await BottleAlarm.setSound({ on: sound, volume }).catch(() => {})
  if (alarmAt) await BottleAlarm.schedule({ at: alarmAt.getTime(), title, body }).catch(() => {})
  else await BottleAlarm.cancel().catch(() => {})
  ringListeners.forEach((l) => l())
  if (!ok) return
  await LocalNotifications.cancel({ notifications: Array.from({ length: MAX }, (_, i) => ({ id: BASE_ID + i })) }).catch(() => {})
  if (plan.length)
    await LocalNotifications.schedule({
      notifications: plan.map((r) => ({ id: r.id, title: r.title, body: r.body, channelId: sound ? CHANNEL : CHANNEL_MUTE, schedule: { at: r.at, allowWhileIdle: true } })),
    }).catch(() => {})
}

// ---- Diagnostic et essais (Réglages) ----

const native = () => Capacitor.isNativePlatform()

/** Points bloquants, dans l'ordre où les régler. */
export const PROBLEMS: { key: keyof Diagnosis; setting: SettingKey; label: string; help: string }[] = [
  { key: 'notifications', setting: 'notifications', label: 'Notifications autorisées', help: 'Sans elles, ni rappel ni alarme visibles.' },
  { key: 'alarmChannel', setting: 'notifications', label: 'Catégorie « Alarme du biberon » active', help: 'Désactivée dans les notifications de l’appli.' },
  { key: 'reminderChannel', setting: 'notifications', label: 'Catégorie « Prochain biberon » active', help: 'Ce sont les rappels 15 / 10 / 5 min.' },
  { key: 'exact', setting: 'exact', label: 'Alarmes et rappels à l’heure exacte', help: 'Sinon Android peut décaler les rappels.' },
  { key: 'battery', setting: 'battery', label: 'Pas de restriction de batterie', help: 'Sur Samsung, une appli « en veille » ne sonne plus.' },
  { key: 'fullScreen', setting: 'fullScreen', label: 'Alarme en plein écran', help: 'Allume l’écran verrouillé comme le réveil.' },
]

export const diagnose = async (): Promise<Diagnosis | null> => (native() ? BottleAlarm.diagnose().catch(() => null) : null)
export const problemCount = (d: Diagnosis | null) => (d ? PROBLEMS.filter((p) => !d[p.key]).length : 0)

export const fixSetting = async (what: SettingKey) => {
  if (!native()) return
  if (what === 'notifications') {
    const d = await BottleAlarm.requestNotifications().catch(() => null)
    ready = null
    if (d && d.notifications && d.alarmChannel && d.reminderChannel) return
  }
  await BottleAlarm.openSettings({ what }).catch(() => {})
}

/** Alarme d'essai dans `sec` secondes (vraie sonnerie, sans toucher à l'alarme du biberon). */
export const testAlarm = async (sec = 10) => {
  if (native()) return BottleAlarm.test({ in: sec })
  setTimeout(() => {
    webRinging = true
    ringListeners.forEach((l) => l())
  }, sec * 1000)
}

/** Rappel d'essai dans `sec` secondes, dans le panneau de notifications. */
export const testReminder = async (sec = 10): Promise<boolean> => {
  ready = null
  const ok = await init().catch(() => false)
  if (!ok) return false
  if (!native()) {
    setTimeout(() => new Notification('Test du rappel', { body: 'Les rappels du biberon s’affichent bien.' }), sec * 1000)
    return true
  }
  await LocalNotifications.schedule({
    notifications: [{ id: 1999, title: 'Test du rappel', body: 'Les rappels du biberon s’affichent bien.', channelId: CHANNEL, schedule: { at: new Date(Date.now() + sec * 1000), allowWhileIdle: true } }],
  })
  return true
}

/** À appeler au retour dans l'appli : reprogramme tout (après un réglage Android modifié). */
export const rescheduleAll = () => {
  lastKey = ''
}
