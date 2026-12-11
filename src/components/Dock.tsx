import { useEffect, useState } from 'react'
import { Bottle, bottlesOf, breastSecs, EXTRA_ML, Feed, fmtClock, hhmm, isActive, predictNext, Side, stopBreast, tapBreast, withBottles } from '../model'
import { dictate } from '../speech'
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
const QUICK: { key: 'urine' | 'stool' | 'vitD' | 'navel'; label: string }[] = [
  { key: 'urine', label: 'Urine' },
  { key: 'stool', label: 'Selle' },
  { key: 'vitD', label: 'Vit. D' },
  { key: 'navel', label: 'Nombril' },
]
const newBottle = (preparedMl: number): Bottle => ({ preparedMl, drunkMl: null, ts: new Date().toISOString() })

/** Deux chronos, sein gauche et sein droit : un appui démarre un côté (et arrête l'autre), un second l'arrête. */
function BreastButtons({ feed, onTap }: { feed: Feed | null; onTap: (side: Side) => void }) {
  const running = feed?.breastStart ? feed.breastSide : null
  const [tick, setTick] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    setTick(Date.now())
    const t = setInterval(() => setTick(Date.now()), 1000)
    return () => clearInterval(t)
  }, [running])
  const secs = feed ? breastSecs(feed, new Date(Math.max(tick, Date.now()))) : { L: 0, R: 0 }
  return (
    <div className="breasts">
      {(['L', 'R'] as Side[]).map((side) => (
        <button key={side} className={`btn breast grow${running === side ? ' run' : ''}`} aria-pressed={running === side} aria-label={`Sein ${side === 'L' ? 'gauche' : 'droit'}`} onClick={() => onTap(side)}>
          <span>Sein {side === 'L' ? 'G' : 'D'}</span>
          <b className="num">{fmtClock(secs[side])}</b>
          <small>{running === side ? 'fin' : secs[side] ? 'reprendre' : 'début'}</small>
        </button>
      ))}
      <div className="breast-total" aria-label="Temps total au sein">
        <span>Total</span>
        <b className="num">{fmtClock(secs.L + secs.R)}</b>
      </div>
    </div>
  )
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
  const startBreast = (side: Side) => {
    const at = new Date()
    saveFeed(tapBreast(recent ?? withBottles(blankFeed(at), []), side, at))
  }
  return (
    <div className="dock">
      <BottleSlider size="dock" prepared={prepared} onPrepared={setChosen} />
      <div className="side">
        <div>
          <div className="big num">{prepared} <small>ml préparés</small></div>
          <div className="muted">{pred.prepareMl > 0 ? `Suggestion : ${pred.prepareMl} ml · glisse sur le biberon` : 'Glisse sur le biberon pour régler'}</div>
        </div>
        <BreastButtons feed={recent} onTap={startBreast} />
        {recent && (
          <button className="btn" onClick={() => saveFeed(withBottles(recent, [...bottlesOf(recent), newBottle(EXTRA_ML)]))}>
            + Complément au biberon de {hhmm(recent.ts)}
          </button>
        )}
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
  /** Session avec le biberon en cours noté (bu = préparé − reste) et, au besoin, un biberon ajouté. */
  const withCurrent = (extra?: Bottle): Feed => {
    const next = bottle ? bottles.map((b, i) => (i === idx ? { ...b, preparedMl: prepared, drunkMl: prepared - r } : b)) : bottles
    return withBottles(feed, extra ? [...next, extra] : next)
  }
  const finish = () => {
    const saved = stopBreast(withCurrent(), new Date())
    saveFeed(saved)
    onDetails(saved)
  }

  const [rec, setRec] = useState(false)
  const [tempOpen, setTempOpen] = useState(false)
  const setTemp = (v: number | null) => saveFeed({ ...feed, tempC: v == null ? null : Math.round(Math.min(42, Math.max(34, v)) * 10) / 10 })
  const tempTxt = feed.tempC != null ? `${feed.tempC.toFixed(1).replace('.', ',')} °C` : null
  const toggle = (k: 'urine' | 'stool' | 'vitD' | 'navel') => saveFeed({ ...feed, [k]: !feed[k] })
  const note = async () => {
    setRec(true)
    try {
      const text = await dictate()
      if (text) saveFeed({ ...feed, notes: feed.notes ? `${feed.notes.trimEnd()} ${text}` : text })
    } catch {
      onDetails(feed) // dictée indisponible : on ouvre la fiche pour taper l'observation
    } finally {
      setRec(false)
    }
  }

  return (
    <div className="dock on col">
      <div className="quick" role="group" aria-label="Cases de la session">
        {QUICK.map((q) => (
          <button key={q.key} role="checkbox" aria-checked={feed[q.key]} className={`qchip${feed[q.key] ? ' on' : ''}`} onClick={() => toggle(q.key)}>{q.label}</button>
        ))}
        <button className={`qchip${feed.notes ? ' on' : ''}${rec ? ' rec' : ''}`} aria-label="Dicter une observation" disabled={rec} onClick={note}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
          Note
        </button>
        <button className={`qchip${feed.tempC != null ? ' on' : ''}`} aria-expanded={tempOpen} onClick={() => { if (feed.tempC == null) setTemp(37); setTempOpen(!tempOpen) }}>
          {tempTxt ?? 'Temp.'}
        </button>
      </div>
      {tempOpen && (
        <div className="row between temp-row">
          <button className="btn" onClick={() => { setTemp(null); setTempOpen(false) }}>Effacer</button>
          <span className="row" style={{ gap: 10 }}>
            <button className="step sm" aria-label="Température moins 0,1" onClick={() => setTemp((feed.tempC ?? 37) - 0.1)}>−</button>
            <b className="num" style={{ fontSize: 22, minWidth: 86, textAlign: 'center' }}>{tempTxt ?? '—'}</b>
            <button className="step sm" aria-label="Température plus 0,1" onClick={() => setTemp((feed.tempC ?? 37) + 0.1)}>+</button>
          </span>
          <button className="btn primary" onClick={() => setTempOpen(false)}>OK</button>
        </div>
      )}
      <div className="dock-main">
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
            <div className="muted">Ajoute un biberon si besoin, sinon « Terminer ».</div>
          </div>
        )}
        <BreastButtons feed={feed} onTap={(side) => saveFeed(tapBreast(feed, side, new Date()))} />
        <div className="row">
          <button className="btn grow" onClick={() => saveFeed(withCurrent(newBottle(bottle ? EXTRA_ML : prepared)))}>
            {bottle ? '+ Complément' : `+ Biberon ${prepared} ml`}
          </button>
          <button className="btn" onClick={() => onDetails(feed)}>Détails</button>
        </div>
        <button className="cta" onClick={finish}>✓ Terminer</button>
      </div>
      </div>
    </div>
  )
}
