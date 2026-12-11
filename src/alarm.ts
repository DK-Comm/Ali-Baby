import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { hhmm } from './model'

// Notifications locales programmées sur le téléphone (aucun serveur) :
//  - 4 rappels : 15, 10 et 5 minutes avant le biberon, puis à l'heure ;
//  - l'alarme de préparation, à l'avance propre à chaque parent (fusionnée si elle tombe sur un rappel).
// Chaque nouveau biberon annule tout et reprogramme l'ensemble.
const BASE_ID = 1000
const CHANNEL = 'biberon'
export const REMINDER_OFFSETS = [15, 10, 5, 0]
const ALL_OFFSETS = Array.from({ length: 13 }, (_, i) => i * 5) // 0 à 60 min : tout ce qui a pu être programmé

let webTimers: ReturnType<typeof setTimeout>[] = []
let ready: Promise<boolean> | null = null
let lastKey = ''

const init = (): Promise<boolean> => {
  ready ??= (async () => {
    if (!Capacitor.isNativePlatform()) {
      if (!('Notification' in window)) return false
      if (Notification.permission === 'default') await Notification.requestPermission()
      return Notification.permission === 'granted'
    }
    let perm = await LocalNotifications.checkPermissions()
    if (perm.display !== 'granted') perm = await LocalNotifications.requestPermissions()
    if (perm.display !== 'granted') return false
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

export interface Planned {
  offset: number
  at: Date
  title: string
  body: string
}

/** Liste des notifications à programmer pour un biberon prévu à `feedAt` (pure, testable). */
export const planNotifications = (feedAt: Date, leadMin: number, reminders: boolean, babyName: string, now: Date): Planned[] => {
  const offsets = new Set<number>([leadMin, ...(reminders ? REMINDER_OFFSETS : [])])
  const who = babyName ? ` de ${babyName}` : ''
  return [...offsets]
    .sort((a, b) => b - a)
    .map((offset) => ({
      offset,
      at: new Date(feedAt.getTime() - offset * 60000),
      title: offset === 0 ? `C’est l’heure du biberon${who}` : `Biberon${who} dans ${offset} min`,
      body: `Prévu à ${hhmm(feedAt)}${offset === leadMin && offset > 0 ? ' · c’est le moment de préparer' : ''}`,
    }))
    .filter((n) => n.at.getTime() > now.getTime() + 1000)
}

/** (Re)programme les notifications du prochain biberon, ou les annule si `feedAt` est nul. */
export const scheduleAlarm = async (feedAt: Date | null, leadMin: number, reminders: boolean, babyName: string): Promise<void> => {
  const key = feedAt ? `${feedAt.getTime()}|${leadMin}|${reminders}|${babyName}` : ''
  if (key === lastKey) return
  lastKey = key
  const ok = await init().catch(() => false)
  const plan = feedAt ? planNotifications(feedAt, leadMin, reminders, babyName, new Date()) : []

  if (!Capacitor.isNativePlatform()) {
    webTimers.forEach(clearTimeout)
    webTimers = ok ? plan.map((n) => setTimeout(() => new Notification(n.title, { body: n.body }), n.at.getTime() - Date.now())) : []
    return
  }
  if (!ok) return
  await LocalNotifications.cancel({ notifications: ALL_OFFSETS.map((o) => ({ id: BASE_ID + o })) }).catch(() => {})
  if (plan.length)
    await LocalNotifications.schedule({
      notifications: plan.map((n) => ({
        id: BASE_ID + n.offset,
        title: n.title,
        body: n.body,
        channelId: CHANNEL,
        schedule: { at: n.at, allowWhileIdle: true },
      })),
    })
}
