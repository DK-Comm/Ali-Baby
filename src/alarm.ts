import { Capacitor, registerPlugin } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { hhmm } from './model'

// Rappels du prochain biberon : une notification par rappel (15, 10, 5 min avant, à l'heure…).
// Chaque nouveau biberon annule tous les rappels en attente et reprogramme la série.
interface BottleAlarmPlugin {
  schedule(o: { at: number; title: string; body: string }): Promise<void>
  cancel(): Promise<void>
  stop(): Promise<void>
  status(): Promise<{ ringing: boolean }>
}
// Module natif Android : vraie alarme (flux « alarme », en boucle), pour réveiller la nuit.
const BottleAlarm = registerPlugin<BottleAlarmPlugin>('BottleAlarm')

const BASE_ID = 1001
const MAX = 6
const CHANNEL = 'biberon'
let webTimers: ReturnType<typeof setTimeout>[] = []
let webRinging = false
const ringListeners = new Set<() => void>()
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

export const scheduleAlarm = async (feedAt: Date | null, reminders: number[], prepMin: number, babyName: string): Promise<void> => {
  const key = `${feedAt?.getTime() ?? ''}|${reminders.join(',')}|${prepMin}|${babyName}`
  if (key === lastKey) return
  lastKey = key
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
  if (alarmAt) await BottleAlarm.schedule({ at: alarmAt.getTime(), title, body }).catch(() => {})
  else await BottleAlarm.cancel().catch(() => {})
  ringListeners.forEach((l) => l())
  if (!ok) return
  await LocalNotifications.cancel({ notifications: Array.from({ length: MAX }, (_, i) => ({ id: BASE_ID + i })) }).catch(() => {})
  if (plan.length)
    await LocalNotifications.schedule({
      notifications: plan.map((r) => ({ id: r.id, title: r.title, body: r.body, channelId: CHANNEL, schedule: { at: r.at, allowWhileIdle: true } })),
    })
}
