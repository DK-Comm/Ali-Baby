import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { hhmm } from './model'

// Une seule alarme à la fois : chaque nouveau biberon annule la précédente et en reprogramme une.
const ID = 1001
const CHANNEL = 'biberon'
let webTimer: ReturnType<typeof setTimeout> | undefined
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
      description: 'Alarme à l’heure du prochain biberon',
      importance: 5,
      visibility: 1,
      vibration: true,
    })
    return true
  })()
  return ready
}

/** Programme l'alarme du prochain biberon (ou l'annule si `at` est nul ou déjà passé). */
export const scheduleAlarm = async (at: Date | null, babyName: string): Promise<void> => {
  const key = at ? String(at.getTime()) : ''
  if (key === lastKey) return
  lastKey = key
  const ok = await init().catch(() => false)
  const title = babyName ? `Biberon de ${babyName}` : 'Heure du biberon'
  const body = at ? `Prévu à ${hhmm(at)}` : ''
  const future = at && at.getTime() > Date.now() + 1000

  if (!Capacitor.isNativePlatform()) {
    clearTimeout(webTimer)
    if (ok && future) webTimer = setTimeout(() => new Notification(title, { body }), at.getTime() - Date.now())
    return
  }
  if (!ok) return
  await LocalNotifications.cancel({ notifications: [{ id: ID }] }).catch(() => {})
  if (future)
    await LocalNotifications.schedule({
      notifications: [{ id: ID, title, body, channelId: CHANNEL, schedule: { at, allowWhileIdle: true } }],
    })
}
