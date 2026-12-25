// Page « Parle » : les 9 sons des pleurs (méthode Dunstan), en planche puis en fiche plein format.
import { useRef, useState } from 'react'
import { useBackClose } from '../backStack'
import { hhmm, isActive, liveFeeds } from '../model'
import { saveFeed, State } from '../store'

export interface Cry { id: string; sound: string; means: string; todo: string; color: string; spot: string; help: string }

export const CRIES: Cry[] = [
  { id: 'eh', sound: 'Èh', means: 'Un rot', todo: 'Faire roter', color: '#f2a33a', spot: 'Son court et répété, comme une petite poussée d’air.', help: 'À la verticale contre l’épaule, petites caresses du bas vers le haut du dos. Reprendre le repas quand le « èh » a cessé.' },
  { id: 'eerh', sound: 'Èèrh', means: 'Gaz, coliques', todo: 'Masser le ventre', color: '#8fcfc0', spot: 'Son appuyé et insistant ; poings serrés, visage rouge, jambes raides, ventre dur.', help: 'Massage du ventre dans le sens des aiguilles d’une montre, jambes repliées vers le ventre. Limiter l’air avalé aux prochains repas.' },
  { id: 'heh', sound: 'Hèh', means: 'Inconfort', todo: 'Vérifier couche, chaleur', color: '#e8796a', spot: 'Comme un souffle au milieu des pleurs.', help: 'Couche mouillée, rougeurs, trop chaud ou trop froid ? Le changer, changer sa position ou ses vêtements.' },
  { id: 'nah', sound: 'Nah', means: 'Soif', todo: 'Le faire téter', color: '#ec9a73', spot: 'La langue va d’avant en arrière sans finir le mouvement de succion.', help: 'Avant 6 mois : pas d’eau, du lait (sein ou biberon).' },
  { id: 'guen', sound: 'Guèn', means: 'Dents', todo: 'Soulager les gencives', color: '#5fb7a6', spot: 'Salive plus que d’habitude, frotte ses gencives.', help: 'Anneau de dentition froid, massage des gencives avec un doigt propre.' },
  { id: 'neh', sound: 'Nèh', means: 'Faim', todo: 'Le nourrir', color: '#93c14f', spot: 'La langue touche le palais puis redescend, comme pour téter.', help: 'Proposer le sein ou le biberon.' },
  { id: 'ouin', sound: 'Ouin', means: 'Trop-plein', todo: 'Le prendre dans les bras', color: '#7fc6d1', spot: 'Menton qui tremble, gestes saccadés, corps raide, bouche grande ouverte.', help: 'Le serrer contre soi, au calme, sans autre stimulation.' },
  { id: 'lelaol', sound: 'Lelaol', means: 'Besoin de présence', todo: 'Interagir avec lui', color: '#f4cf2f', spot: 'Ton triste et plaintif.', help: 'Câlins, voix douce, rester près de lui.' },
  { id: 'aoh', sound: 'Aoh', means: 'Fatigue', todo: 'L’aider à dormir', color: '#f2a5ab', spot: 'Bouche ovale, comme un bâillement.', help: 'Le coucher doucement dans un endroit calme.' },
]

const NOTE_WINDOW_MS = 60 * 60_000

/** Session à laquelle rattacher la note : celle en cours, sinon la dernière de moins d'une heure. */
const targetFeed = (s: State) => {
  const fs = liveFeeds(s.feeds)
  const active = [...fs].reverse().find(isActive)
  if (active) return active
  const last = fs[fs.length - 1]
  return last && Date.now() - new Date(last.ts).getTime() < NOTE_WINDOW_MS ? last : null
}

const speak = (txt: string) => {
  try {
    const u = new SpeechSynthesisUtterance(txt)
    u.lang = 'fr-FR'
    u.rate = 0.8
    speechSynthesis.cancel()
    speechSynthesis.speak(u)
  } catch {
    /* synthèse vocale absente */
  }
}

export function Parle({ s }: { s: State }) {
  const [open, setOpen] = useState<number | null>(null)
  return (
    <div className="page parle">
      <h1>Parle</h1>
      <div className="muted pa-sub">Ce que ses pleurs veulent dire · touche une case</div>
      <div className="pa-grid">
        {CRIES.map((c, i) => (
          <button key={c.id} className="pa-card" style={{ background: c.color }} onClick={() => setOpen(i)}>
            <b>{c.sound}</b>
            <span>{c.means}</span>
            <i>{c.todo}</i>
          </button>
        ))}
      </div>
      <div className="muted pa-note">
        D’après la méthode de Priscilla Dunstan. Ce sont des repères, pas un diagnostic : si les pleurs sont inhabituels ou inconsolables, appelez Info-Santé 811.
      </div>
      {open != null && <CrySheet s={s} at={open} onAt={setOpen} onClose={() => setOpen(null)} />}
    </div>
  )
}

function CrySheet({ s, at, onAt, onClose }: { s: State; at: number; onAt: (i: number) => void; onClose: () => void }) {
  useBackClose(true, onClose)
  const c = CRIES[at]
  const go = (d: number) => onAt((at + d + CRIES.length) % CRIES.length)
  const [done, setDone] = useState('')
  const feed = targetFeed(s)
  const note = () => {
    if (!feed) return
    const line = `Pleurs : ${c.means.toLowerCase()} (${c.sound})`
    saveFeed({ ...feed, notes: feed.notes ? `${feed.notes} · ${line}` : line })
    setDone(`Noté dans la session de ${hhmm(new Date(feed.ts))}`)
    setTimeout(() => setDone(''), 2500)
  }
  const touch = useRef<{ x: number; y: number } | null>(null)
  return (
    <div className="pa-back" onClick={onClose}>
      <div
        className="pa-sheet"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
        onTouchEnd={(e) => {
          const t = touch.current
          touch.current = null
          if (!t) return
          const dx = e.changedTouches[0].clientX - t.x
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(e.changedTouches[0].clientY - t.y) * 1.5) go(dx < 0 ? 1 : -1)
        }}
      >
        <div className="pa-head" style={{ background: c.color }}>
          <b>{c.sound}</b>
          <div>{c.means}</div>
          <i>→ {c.todo}</i>
          <button className="pa-nav l" aria-label="Son précédent" onClick={() => go(-1)}>‹</button>
          <button className="pa-nav r" aria-label="Son suivant" onClick={() => go(1)}>›</button>
          <button className="pa-x" aria-label="Fermer" onClick={onClose}>✕</button>
        </div>
        <div className="pa-body">
          <h3>Comment le reconnaître</h3>
          <p>{c.spot}</p>
          <h3>Que faire</h3>
          <p>{c.help}</p>
        </div>
        <div className="pa-btns">
          <button onClick={() => speak(c.sound)}>▶ Écouter</button>
          <button className="primary" disabled={!feed} onClick={note}>＋ Noter « {c.means.toLowerCase()} »</button>
        </div>
        <div className="muted pa-hint">{done || (feed ? `Ajouté à l’observation de la session de ${hhmm(new Date(feed.ts))}` : 'Lance une session pour pouvoir noter le pleur')}</div>
      </div>
    </div>
  )
}
