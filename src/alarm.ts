import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { hhmm } from './model'

// Rappels du prochain biberon : une notification par rappel (15, 10, 5 min avant, à l'heure…).
// Chaque nouveau biberon annule tous les rappels en attente et reprogramme la série.
const BASE_ID = 1001
const MAX = 6
const CHANNEL = 'biberon'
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

export const scheduleAlarm = async (feedAt: Date | null, reminders: number[], babyName: string): Promise<void> => {
  const key = `${feedAt?.getTime() ?? ''}|${reminders.join(',')}|${babyName}`
  if (key === lastKey) return
  lastKey = key
  const ok = await init().catch(() => false)
  const plan = planReminders(feedAt, reminders, babyName, new Date())

  if (!Capacitor.isNativePlatform()) {
    webTimers.forEach(clearTimeout)
    webTimers = ok ? plan.map((r) => setTimeout(() => new Notification(r.title, { body: r.body }), r.at.getTime() - Date.now())) : []
    return
  }
  if (!ok) return
  await LocalNotifications.cancel({ notifications: Array.from({ length: MAX }, (_, i) => ({ id: BASE_ID + i })) }).catch(() => {})
  if (plan.length)
    await LocalNotifications.schedule({
      notifications: plan.map((r) => ({ id: r.id, title: r.title, body: r.body, channelId: CHANNEL, schedule: { at: r.at, allowWhileIdle: true } })),
    })
}
