import { useState } from 'react'
import { Bottle, bottlesOf, EXTRA_ML, Feed, hhmm, isOpen, predictNext, withBottles } from '../model'
import { saveFeed, State } from '../store'
import { BottleSlider } from './BottleSlider'

interface Props {
  s: State
  sorted: Feed[]
  now: Date
  /** Horodate un nouveau biberon avec la quantité préparée. */
  onStart: (preparedMl: number) => void
  /** Ouvre la fiche (cases, sein, température, observations). */
  onDetails: (f: Feed) => void
}

/**
 * Bandeau fixe en bas de l'accueil, pensé pour le pouce : le biberon (curseurs) et le bouton d'action
 * côte à côte. Deux états : « nouveau biberon » puis « biberon en cours ».
 */
export function Dock({ s, sorted, now, onStart, onDetails }: Props) {
  const last = sorted[sorted.length - 1]
  const ongoing = last && isOpen(last) ? last : null
  if (ongoing) {
    const idx = bottlesOf(ongoing).findIndex((b) => b.drunkMl == null)
    return <Ongoing key={`${ongoing.id}-${idx}`} feed={ongoing} idx={idx} onDetails={onDetails} />
  }
  return <Idle s={s} sorted={sorted} now={now} last={last} onStart={onStart} />
}

function Idle({ s, sorted, now, last, onStart }: Pick<Props, 's' | 'sorted' | 'now' | 'onStart'> & { last?: Feed }) {
  const pred = predictNext(sorted, s.settings, now)
  const [chosen, setChosen] = useState<number | null>(null)
  const prepared = chosen ?? pred.prepareMl
  // Complément rapide : proposé pendant l'heure qui suit le dernier biberon terminé.
  const recent = last && now.getTime() - new Date(last.ts).getTime() < 3600000 ? last : null
  return (
    <div className="dock">
      <BottleSlider size="dock" prepared={prepared} onPrepared={setChosen} />
      <div className="side">
        <div>
          <div className="big num">{prepared} <small>ml préparés</small></div>
          <div className="muted">{pred.prepareMl > 0 ? `Suggestion : ${pred.prepareMl} ml · glisse sur le biberon` : 'Glisse sur le biberon pour régler'}</div>
        </div>
        {recent && (
          <button className="btn" onClick={() => saveFeed(withBottles(recent, [...bottlesOf(recent), { preparedMl: EXTRA_ML, drunkMl: null, ts: new Date().toISOString() }]))}>
            + Complément au biberon de {hhmm(recent.ts)}
          </button>
        )}
        <button
          className="cta"
          onClick={() => {
            onStart(prepared)
            setChosen(null)
          }}
        >
          {prepared > 0 ? '🍼 Biberon maintenant' : 'Tétée maintenant'}
        </button>
      </div>
    </div>
  )
}

function Ongoing({ feed, idx, onDetails }: { feed: Feed; idx: number; onDetails: (f: Feed) => void }) {
  const bottles = bottlesOf(feed)
  const [prepared, setPrepared] = useState(bottles[idx].preparedMl)
  const [rest, setRest] = useState(0) // par défaut : tout bu ; on remonte le rond foncé s'il reste du lait
  const r = Math.min(rest, prepared)
  const commit = (extra?: Bottle): Feed => {
    const next = bottles.map((b, i) => (i === idx ? { ...b, preparedMl: prepared, drunkMl: prepared - r } : b))
    const saved = withBottles(feed, extra ? [...next, extra] : next)
    saveFeed(saved)
    return saved
  }
  return (
    <div className="dock on">
      <BottleSlider size="dock" prepared={prepared} rest={r} onPrepared={setPrepared} onRest={setRest} />
      <div className="side">
        <div>
          <div className="muted">
            {idx === 0 ? 'Biberon' : `Complément ${idx}`} de {hhmm(feed.ts)} · {prepared} ml préparés
          </div>
          <div className="big num">{prepared - r} <small>ml bus</small></div>
          <div className="muted">{r > 0 ? `Reste non bu : ${r} ml` : 'Tout bu · remonte le rond foncé s’il en reste'}</div>
        </div>
        <div className="row">
          <button className="btn grow" onClick={() => commit({ preparedMl: EXTRA_ML, drunkMl: null, ts: new Date().toISOString() })}>+ Complément</button>
          <button className="btn" onClick={() => onDetails(feed)}>Détails</button>
        </div>
        <button className="cta" onClick={() => onDetails(commit())}>✓ Terminer</button>
      </div>
    </div>
  )
}
