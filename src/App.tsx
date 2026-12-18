import { App as CapApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { useEffect, useMemo, useRef, useState } from 'react'
import { alarmRinging, onRinging, scheduleAlarm, setRemoteContext, stopAlarm } from './alarm'
import { Home } from './components/Home'
import { Journal } from './components/Journal'
import { Login } from './components/Login'
import { SettingsPage } from './components/SettingsPage'
import { Stats } from './components/Stats'
import { dutyList, Feed, hhmm, isActive, liveFeeds, myNextFeedAt, sameName, slotTimes, withBottles } from './model'
import { Dock } from './components/Dock'
import { UpdateBanner } from './components/UpdateCard'
import { Growth } from './growth/Growth'
import { liveMeasures } from './growth/model'
import { schedulePushSheet } from './sheets'
import { blankFeed, getState, saveFeed, syncNow, useStore, setDockOpen, setGrowthDockOpen } from './store'

type Tab = 'home' | 'journal' | 'stats' | 'growth' | 'settings'
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'journal', label: 'Journal', icon: 'M4 5h16M4 12h16M4 19h16' },
  { id: 'stats', label: 'Stats', icon: 'M4 20V10M10 20V4M16 20v-7M22 20H2' },
  { id: 'home', label: 'Accueil', icon: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z' },
  { id: 'growth', label: 'Poids', icon: 'M3 17l5-6 4 3 5-8 4 5M3 21h18' },
  { id: 'settings', label: 'Réglages', icon: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2' },
]

export default function App() {
  const s = useStore()
  const [tab, setTab] = useState<Tab>('home')
  const [now, setNow] = useState(() => new Date())
  // Session passée en cours de correction : ouverte dans la fiche unique (bandeau).
  const [editing, setEditing] = useState<Feed | null>(null)
  const sorted = useMemo(() => liveFeeds(s.feeds), [s.feeds])
  const logged = !!s.profile

  // Horloge de l'écran + synchro périodique et au retour au premier plan.
  useEffect(() => {
    if (!logged) return
    const tick = setInterval(() => setNow(new Date()), 20000)
    const poll = setInterval(() => void syncNow(), 60000)
    const wake = () => {
      if (document.visibilityState === 'visible') {
        setNow(new Date())
        void syncNow()
      }
    }
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('online', wake)
    const sub = Capacitor.isNativePlatform() ? CapApp.addListener('resume', wake) : null
    void syncNow()
    return () => {
      clearInterval(tick)
      clearInterval(poll)
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('online', wake)
      void sub?.then((h) => h.remove())
    }
  }, [logged])

  // Alarme : reprogrammée dès que le dernier biberon ou l'intervalle change (y compris via la synchro).
  // Tour de garde : si un prénom est choisi pour un biberon, seul ce téléphone-là sonne pour lui.
  const me = s.profile?.name ?? ''
  const slots = slotTimes(sorted, s.settings.intervalMin)
  const who = dutyList(sorted, s.settings.duty)
  const mine = myNextFeedAt(slots, who, me)
  const nextTs = mine?.getTime() ?? null
  const skipped = slots.findIndex((t) => t.getTime() === nextTs)
  const dutyNote = skipped > 0 ? who.slice(0, skipped).map((w, i) => `${w} donne ${hhmm(slots[i])}`).join(', ') : slots.length && !mine ? 'tous les biberons à venir sont attribués à l’autre parent' : who[0] && sameName(who[0], me) ? `${me} donne ${hhmm(slots[0])}` : ''
  useEffect(() => {
    if (logged) void scheduleAlarm(nextTs ? new Date(nextTs) : null, s.reminders, s.prepMin, s.settings.babyName, s.alarmSound, s.alarmVolume, dutyNote)
  }, [logged, nextTs, s.reminders, s.prepMin, s.settings.babyName, s.alarmSound, s.alarmVolume, dutyNote])
  // Appli fermée : le téléphone vérifie seul sur GitHub, avant les rappels et avant de sonner, qu'un biberon
  // n'a pas déjà été donné sur l'autre téléphone (alarme et rappels recalés si c'est le cas).
  const baseTs = sorted[sorted.length - 1]?.ts ?? ''
  useEffect(() => {
    if (!logged) return
    setRemoteContext({
      token: s.profile?.token ?? '',
      owner: s.profile?.owner ?? '',
      repo: s.profile?.repo ?? '',
      baseTs,
      feedAt: nextTs ?? 0,
      intervalMin: s.settings.intervalMin,
      prepMin: s.prepMin,
      reminders: s.reminders,
      me,
      babyName: s.settings.babyName,
      dutyBase: s.settings.duty?.base ?? '',
      dutyWho: s.settings.duty?.who ?? [],
    })
  }, [logged, s.profile, baseTs, nextTs, s.settings.intervalMin, s.prepMin, s.reminders, me, s.settings.babyName, s.settings.duty])

  // Alarme en train de sonner : bandeau pour l'arrêter depuis l'appli.
  const [ringing, setRinging] = useState(false)
  useEffect(() => {
    const check = () => void alarmRinging().then(setRinging)
    check()
    const off = onRinging(check)
    return () => {
      off()
    }
  }, [now])

  // Tableur Google : renvoyé quelques secondes après chaque changement (saisie locale ou reçue de l'autre téléphone).
  useEffect(() => {
    if (logged) schedulePushSheet(sorted, s.settings, liveMeasures(s.measures))
  }, [logged, sorted, s.settings, s.measures])

  // Geste / bouton « retour » : ferme la fiche, puis replie le bandeau biberon, sinon met l'appli en arrière-plan.
  const back = useRef<() => boolean>(() => false)
  back.current = () => {
    if (editing) setEditing(null)
    else if (tab === 'home' && s.dockOpen) setDockOpen(false)
    else if (tab === 'growth' && s.growthDockOpen) setGrowthDockOpen(false)
    else return false
    return true
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') back.current()
    }
    window.addEventListener('keydown', key)
    const sub = Capacitor.isNativePlatform() ? CapApp.addListener('backButton', () => void (back.current() || CapApp.minimizeApp())) : null
    return () => {
      window.removeEventListener('keydown', key)
      void sub?.then((h) => h.remove())
    }
  }, [])

  if (!s.profile) return <Login />

  // Horodatage : la session est enregistrée tout de suite (l'alarme part), le bu se note ensuite.
  const start = (preparedMl: number, extras: Partial<Feed> = {}) => {
    const at = new Date()
    setNow(at)
    saveFeed({ ...withBottles(blankFeed(at), preparedMl > 0 ? [{ preparedMl, drunkMl: null }] : []), ...extras })
  }
  // Appui sur une session : la session en cours s'ouvre dans le bandeau, une session passée en correction.
  const openEdit = (f: Feed) => {
    const cur = getState().feeds[f.id] ?? f
    const last = sorted[sorted.length - 1]
    if (last && last.id === cur.id && isActive(cur)) {
      setTab('home')
      setDockOpen(true)
    } else setEditing(cur)
  }

  return (
    <div className="app">
      {ringing && (
        <button className="ringing" onClick={() => void stopAlarm()}>
          🔔 Alarme du biberon — <b>Arrêter</b>
        </button>
      )}
      {tab === 'home' && <UpdateBanner onOpen={() => setTab('settings')} />}
      {tab === 'home' && <Home s={s} sorted={sorted} now={now} onEdit={openEdit} goSettings={() => setTab('settings')} />}
      {tab === 'journal' && <Journal s={s} sorted={sorted} onEdit={openEdit} />}
      {tab === 'stats' && <Stats s={s} sorted={sorted} now={now} />}
      {tab === 'growth' && <Growth s={s} goSettings={() => setTab('settings')} />}
      {tab === 'settings' && <SettingsPage s={s} />}
      {(tab === 'home' || editing) && (
        <Dock s={s} sorted={sorted} now={now} onStart={start} open={s.dockOpen} onOpen={setDockOpen} editing={editing} onEditEnd={() => setEditing(null)} />
      )}
      <nav className="nav">
        {TABS.map((t) => (
          <button key={t.id} className={`${tab === t.id ? 'on' : ''}${t.id === 'home' ? ' home-tab' : ''}`} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={t.icon} /></svg>
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  )
}
