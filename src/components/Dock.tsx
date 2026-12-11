import { useEffect, useState } from 'react'
import { Bottle, bottlesOf, EXTRA_ML, Feed, hhmm, isActive, predictNext, stopBreast, withBottles } from '../model'
import { blankFeed, saveFeed, State } from '../store'
import { BottleSlider } from './BottleSlider'

interface Props {
  s: State
  sorted: Feed[]
  now: Date
  /** Horodate un nouveau biberon avec la quantité préparée. */
  onStart: (preparedMl: number) => void
  /** Ouvre la fiche (cases, température, observations). */
  onDetails: (f: Feed) => void
}

const RECENT_MS = 3600000
const newBottle = (preparedMl: number): Bottle => ({ preparedMl, drunkMl: null, ts: new Date().toISOString() })
const clock = (ms: number) => {
  const sec = Math.max(0, Math.floor(ms / 1000))
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`
}

/**
 * Bandeau fixe en bas de l'accueil, pensé pour le pouce : le biberon (curseurs) et les boutons d'action
 * côte à côte. Deux états : « nouveau biberon » puis « session en cours » (biberon à noter et/ou sein).
 */
export function Dock({ s, sorted, now, onStart, onDetails }: Props) {
  const last = sorted[sorted.length - 1]
  if (last && isActive(last)) {
    const idx = bottlesOf(last).findIndex((b) => b.drunkMl == null)
    return <Ongoing key={`${last.id}-${idx}`} feed={last} idx={idx} onDetails={onDetails} />
  }
  return <Idle s={s} sorted={sorted} now={now} last={last} onStart={onStart} />
}

function Idle({ s, sorted, now, last, onStart }: Pick<Props, 's' | 'sorted' | 'now' | 'onStart'> & { last?: Feed }) {
  const pred = predictNext(sorted, s.settings, now)
  const [chosen, setChosen] = useState<number | null>(null)
  const prepared = chosen ?? pred.prepareMl
  // Pendant l'heure qui suit le dernier biberon, sein et complément se rattachent à la même session.
  const recent = last && now.getTime() - new Date(last.ts).getTime() < RECENT_MS ? last : null
  const startBreast = () => {
    const at = new Date()
    saveFeed({ ...(recent ?? withBottles(blankFeed(at), [])), breastStart: at.toISOString() })
  }
  return (
    <div className="dock">
      <BottleSlider size="dock" prepared={prepared} onPrepared={setChosen} />
      <div className="side">
        <div>
          <div className="big num">{prepared} <small>ml préparés</small></div>
          <div className="muted">{pred.prepareMl > 0 ? `Suggestion : ${pred.prepareMl} ml · glisse sur le biberon` : 'Glisse sur le biberon pour régler'}</div>
        </div>
        <div className="row">
          <button className="btn grow" onClick={startBreast}>Sein : début</button>
          {recent && (
            <button className="btn grow" onClick={() => saveFeed(withBottles(recent, [...bottlesOf(recent), newBottle(EXTRA_ML)]))}>
              + Complément {hhmm(recent.ts)}
            </button>
          )}
        </div>
        <button
          className="cta"
          disabled={prepared === 0}
          onClick={() => {
            onStart(prepared)
            setChosen(null)
          }}
        >
          🍼 Biberon maintenant
        </button>
      </div>
    </div>
  )
}

function Ongoing({ feed, idx, onDetails }: { feed: Feed; idx: number; onDetails: (f: Feed) => void }) {
  const bottles = bottlesOf(feed)
  const bottle = idx >= 0 ? bottles[idx] : null
  // Sans biberon à noter (sein seul), le biberon sert à régler la quantité d'un biberon à ajouter.
  const [prepared, setPrepared] = useState(bottle ? bottle.preparedMl : bottles.length ? EXTRA_ML : 90)
  const [rest, setRest] = useState(0) // par défaut : tout bu ; on remonte le rond foncé s'il reste du lait
  const r = Math.min(rest, prepared)
  const running = !!feed.breastStart
  const [tick, setTick] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => setTick(Date.now()), 1000)
    return () => clearInterval(t)
  }, [running])

  /** Session avec le biberon en cours noté (bu = préparé − reste) et, au besoin, un biberon ajouté. */
  const withCurrent = (extra?: Bottle): Feed => {
    const next = bottle ? bottles.map((b, i) => (i === idx ? { ...b, preparedMl: prepared, drunkMl: prepared - r } : b)) : bottles
    return withBottles(feed, extra ? [...next, extra] : next)
  }
  const toggleBreast = () =>
    saveFeed(running ? stopBreast(feed, new Date()) : { ...feed, breastStart: new Date().toISOString() })
  const finish = () => {
    const saved = stopBreast(withCurrent(), new Date())
    saveFeed(saved)
    onDetails(saved)
  }

  return (
    <div className="dock on">
      {bottle ? (
        <BottleSlider size="dock" prepared={prepared} rest={r} onPrepared={setPrepared} onRest={setRest} />
      ) : (
        <BottleSlider size="dock" prepared={prepared} onPrepared={setPrepared} />
      )}
      <div className="side">
        {bottle ? (
          <div>
            <div className="muted">{idx === 0 ? 'Biberon' : `Complément ${idx}`} de {hhmm(feed.ts)} · {prepared} ml préparés</div>
            <div className="big num">{prepared - r} <small>ml bus</small></div>
            <div className="muted">{r > 0 ? `Reste non bu : ${r} ml` : 'Tout bu · remonte le rond foncé s’il en reste'}</div>
          </div>
        ) : (
          <div>
            <div className="muted">Session de {hhmm(feed.ts)} · sein</div>
            <div className="big num">{feed.breastMin} <small>min de sein</small></div>
          </div>
        )}
        <button className={`btn breast${running ? ' run' : ''}`} onClick={toggleBreast}>
          {running ? (
            <>Sein : fin <b className="num">{clock(tick - new Date(feed.breastStart!).getTime())}</b></>
          ) : (
            <>Sein : début{feed.breastMin > 0 && bottle ? ` · déjà ${feed.breastMin} min` : ''}</>
          )}
        </button>
        <div className="row">
          <button className="btn grow" onClick={() => saveFeed(withCurrent(newBottle(bottle ? EXTRA_ML : prepared)))}>
            {bottle ? '+ Complément' : `+ Biberon ${prepared} ml`}
          </button>
          <button className="btn" onClick={() => onDetails(feed)}>Détails</button>
        </div>
        <button className="cta" onClick={finish}>✓ Terminer</button>
      </div>
    </div>
  )
}
