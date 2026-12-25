import { closeTop } from './backStack'
import { DiaperQuick, openDiaper } from './diaper/Diapers'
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
import { Guide, guideBack } from './guide/Guide'
import { CarnetTab, carnetBack } from './carnet/Carnet'
import { Allait } from './allait/Allait'
import { Parle } from './parle/Parle'
import { VoiceSheet } from './voice/VoiceSheet'
import { Nav, navBack, Tab } from './components/Nav'
import { liveMeasures } from './growth/model'
import { justUpdated } from './liveUpdate'
import { schedulePushSheet } from './sheets'
import { blankFeed, deleteFeed, getState, saveFeed, syncNow, useStore, setDockOpen, setGrowthDockOpen } from './store'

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
  const [undo, setUndo] = useState<{ id: string; at: string } | null>(null)
  const [updatedTo, setUpdatedTo] = useState(justUpdated)
  useEffect(() => {
    if (!updatedTo) return
    const t = setTimeout(() => setUpdatedTo(null), 4000)
    return () => clearTimeout(t)
  }, [updatedTo])
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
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
    if (logged) schedulePushSheet(sorted, s.settings, liveMeasures(s.measures), Object.values(s.diapers ?? {}))
  }, [logged, sorted, s.settings, s.measures, s.diapers])

  // Geste / bouton « retour » : ferme la fiche, puis replie le bandeau biberon, sinon met l'appli en arrière-plan.
  const back = useRef<() => boolean>(() => false)
  back.current = () => {
    // 1) fenêtre ou bulle ouverte  2) bandeau / page interne  3) retour à l'accueil  4) sortie de l'appli
    if (closeTop()) return true
    if (navBack.current()) return true
    if (editing) setEditing(null)
    else if (tab === 'guide' && guideBack.current()) return true
    else if (tab === 'carnet' && carnetBack.current()) return true
    else if (tab === 'home' && s.dockOpen) setDockOpen(false)
    else if (tab === 'growth' && s.growthDockOpen) setGrowthDockOpen(false)
    else if (tab !== 'home') setTab('home')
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
    const f = { ...withBottles(blankFeed(at), preparedMl > 0 ? [{ preparedMl, drunkMl: null }] : []), ...extras }
    saveFeed(f)
    // Un appui involontaire sur le biberon s'annule pendant 6 secondes.
    if (undoTimer.current) clearTimeout(undoTimer.current)
    setUndo({ id: f.id, at: hhmm(at) })
    undoTimer.current = setTimeout(() => setUndo(null), 6000)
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
      {updatedTo && !undo && (
        <div className="undo-toast" role="status" onClick={() => setUpdatedTo(null)}>
          <span>✓ Appli mise à jour · version {updatedTo}</span>
        </div>
      )}
      {undo && (
        <div className="undo-toast" role="status">
          <span>🍼 Biberon lancé à {undo.at}</span>
          <button onClick={() => { deleteFeed(undo.id); setUndo(null) }}>Annuler</button>
          <i />
        </div>
      )}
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
      {tab === 'guide' && <Guide s={s} />}
      {tab === 'carnet' && <CarnetTab s={s} onExit={() => setTab('home')} />}
      {tab === 'allait' && <Allait s={s} />}
      {tab === 'parle' && <Parle s={s} />}
      <VoiceSheet />
      {(tab === 'home' || editing) && (
        <Dock s={s} sorted={sorted} now={now} onStart={start} open={s.dockOpen} onOpen={setDockOpen} editing={editing} onEditEnd={() => setEditing(null)} />
      )}
      <DiaperQuick s={s} sorted={sorted} />
      <Nav
        tab={tab}
        onTab={(t) => (t === 'couche' ? openDiaper() : setTab(t))}
        onBottle={() => {
          setTab('home')
          setDockOpen(true)
        }}
      />
    </div>
  )
}
