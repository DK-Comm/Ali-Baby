import { ReactNode, useEffect, useRef, useState } from 'react'
import { Bottle, bottlesOf, breastSecs, EXTRA_ML, Feed, fmtClock, hhmm, isActive, predictNext, Side, stopBreast, tapBreast, withBottles } from '../model'
import { dictate } from '../speech'
import { blankFeed, saveFeed, State } from '../store'
import { BottleSlider } from './BottleSlider'

interface Props {
  s: State
  sorted: Feed[]
  now: Date
  /** Horodate un nouveau biberon avec la quantité préparée et les cases déjà cochées. */
  onStart: (preparedMl: number, extras?: Partial<Extra>) => void
  /** Bandeau déplié ou replié (languette). */
  open: boolean
  onOpen: (open: boolean) => void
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
export type Extra = Pick<Feed, 'urine' | 'stool' | 'vitD' | 'navel' | 'notes' | 'tempC'>
const NO_EXTRA: Extra = { urine: false, stool: false, vitD: false, navel: false, notes: '', tempC: null }

/** Cases, température et observation (saisie ou dictée) : toujours visibles dans le bandeau. */
function Extras({ v, onChange }: { v: Extra; onChange: (p: Partial<Extra>) => void }) {
  const [rec, setRec] = useState(false)
  const [tempOpen, setTempOpen] = useState(false)
  const [text, setText] = useState(v.notes)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => setText(v.notes), [v.notes])
  const setTemp = (x: number | null) => onChange({ tempC: x == null ? null : Math.round(Math.min(42, Math.max(34, x)) * 10) / 10 })
  const tempTxt = v.tempC != null ? `${v.tempC.toFixed(1).replace('.', ',')} °C` : null
  const speak = async () => {
    setRec(true)
    try {
      const said = await dictate()
      if (said) {
        const next = text ? `${text.trimEnd()} ${said}` : said
        setText(next)
        onChange({ notes: next })
      }
    } catch {
      input.current?.focus() // dictée indisponible : on tape l'observation
    } finally {
      setRec(false)
    }
  }
  return (
    <>
      <div className="quick" role="group" aria-label="Cases de la session">
        {QUICK.map((q) => (
          <button key={q.key} role="checkbox" aria-checked={v[q.key]} className={`qchip${v[q.key] ? ' on' : ''}`} onClick={() => onChange({ [q.key]: !v[q.key] })}>{q.label}</button>
        ))}
        <button className={`qchip${v.tempC != null ? ' on' : ''}`} aria-expanded={tempOpen} aria-label="Température" onClick={() => { if (v.tempC == null) setTemp(37); setTempOpen(!tempOpen) }}>
          {tempTxt ?? 'Temp.'}
        </button>
      </div>
      {tempOpen && (
        <div className="row between temp-row">
          <button className="btn" onClick={() => { setTemp(null); setTempOpen(false) }}>Effacer</button>
          <span className="row" style={{ gap: 10 }}>
            <button className="step sm" aria-label="Température moins 0,1" onClick={() => setTemp((v.tempC ?? 37) - 0.1)}>−</button>
            <b className="num" style={{ fontSize: 22, minWidth: 86, textAlign: 'center' }}>{tempTxt ?? '—'}</b>
            <button className="step sm" aria-label="Température plus 0,1" onClick={() => setTemp((v.tempC ?? 37) + 0.1)}>+</button>
          </span>
          <button className="btn primary" onClick={() => setTempOpen(false)}>OK</button>
        </div>
      )}
      <div className="obs">
        <input
          ref={input}
          className="input"
          placeholder="Observation…"
          aria-label="Observation"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => text !== v.notes && onChange({ notes: text })}
        />
        <button className={`mic${rec ? ' rec' : ''}`} aria-label="Dicter une observation" disabled={rec} onClick={speak}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
        </button>
      </div>
    </>
  )
}

/** Bandeau repliable : la languette (biberon) se tire vers le haut pour ouvrir, vers le bas pour fermer ; un appui bascule. */
export function Shell({ open, onOpen, live, label, children, icon = '🍼', name = 'biberon' }: { open: boolean; onOpen: (o: boolean) => void; live?: boolean; label: string; children: ReactNode; icon?: string; name?: string }) {
  const y0 = useRef<number | null>(null)
  const up = (y: number) => {
    if (y0.current == null) return
    const dy = y - y0.current
    y0.current = null
    onOpen(dy < -14 ? true : dy > 14 ? false : !open)
  }
  // Un glissement vers le bas depuis le haut du bandeau le referme aussi.
  const grab = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      y0.current = e.clientY
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => up(e.clientY),
    onPointerCancel: () => (y0.current = null),
  }
  return (
    <div className={`dock col${live ? ' on' : ''}${open ? '' : ' closed'}`}>
      <button className="dock-tab" aria-expanded={open} aria-label={open ? `Replier le bandeau ${name}` : `Ouvrir le bandeau ${name}`} {...grab}>
        <span aria-hidden="true">{icon}</span>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={open ? 'M6 9l6 6 6-6' : 'M6 15l6-6 6 6'} /></svg>
      </button>
      {open ? (
        <>
          <div className="dock-grip" aria-hidden="true" {...grab}><i /></div>
          {children}
        </>
      ) : (
        <button className="dock-band" onClick={() => onOpen(true)}>{label}</button>
      )}
    </div>
  )
}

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
export function Dock({ s, sorted, now, onStart, onDetails, open, onOpen }: Props) {
  const last = sorted[sorted.length - 1]
  if (last && isActive(last)) {
    const idx = bottlesOf(last).findIndex((b) => b.drunkMl == null)
    return <Ongoing key={`${last.id}-${idx}`} feed={last} idx={idx} onDetails={onDetails} open={open} onOpen={onOpen} />
  }
  return <Idle s={s} sorted={sorted} now={now} last={last} onStart={onStart} open={open} onOpen={onOpen} />
}

function Idle({ s, sorted, now, last, onStart, open, onOpen }: Pick<Props, 's' | 'sorted' | 'now' | 'onStart' | 'open' | 'onOpen'> & { last?: Feed }) {
  const pred = predictNext(sorted, s.settings, now)
  const [chosen, setChosen] = useState<number | null>(null)
  const prepared = chosen ?? pred.prepareMl
  // Cases cochées avant de lancer : reportées sur la session au démarrage (biberon ou sein).
  const [draft, setDraft] = useState<Extra>(NO_EXTRA)
  const picked = (): Partial<Extra> => ({
    ...(draft.urine && { urine: true }),
    ...(draft.stool && { stool: true }),
    ...(draft.vitD && { vitD: true }),
    ...(draft.navel && { navel: true }),
    ...(draft.notes && { notes: draft.notes }),
    ...(draft.tempC != null && { tempC: draft.tempC }),
  })
  // Pendant l'heure qui suit le dernier biberon, sein et complément se rattachent à la même session.
  const recent = last && now.getTime() - new Date(last.ts).getTime() < RECENT_MS ? last : null
  const startBreast = (side: Side) => {
    const at = new Date()
    saveFeed(tapBreast({ ...(recent ?? withBottles(blankFeed(at), [])), ...picked() }, side, at))
    setDraft(NO_EXTRA)
  }
  return (
    <Shell open={open} onOpen={onOpen} label={`Biberon${pred.prepareMl ? ` · ${pred.prepareMl} ml suggérés` : ''}`}>
      <Extras v={draft} onChange={(p) => setDraft({ ...draft, ...p })} />
      <div className="dock-main">
      <BottleSlider size="dock" prepared={prepared} onPrepared={setChosen} />
      <div className="side">
        <div>
          <div className="big num">{prepared} <small>ml préparés</small></div>
          <div className="muted">{pred.prepareMl > 0 ? `Suggestion : ${pred.prepareMl} ml · glisse sur le biberon` : 'Glisse sur le biberon pour régler'}</div>
        </div>
        <BreastButtons feed={recent} onTap={startBreast} />
        {recent && (
          <button className="btn" onClick={() => { saveFeed({ ...withBottles(recent, [...bottlesOf(recent), newBottle(EXTRA_ML)]), ...picked() }); setDraft(NO_EXTRA) }}>
            + Complément au biberon de {hhmm(recent.ts)}
          </button>
        )}
        <button
          className="cta"
          disabled={prepared === 0}
          onClick={() => {
            onStart(prepared, picked())
            setChosen(null)
            setDraft(NO_EXTRA)
          }}
        >
          🍼 Biberon maintenant
        </button>
      </div>
      </div>
    </Shell>
  )
}

function Ongoing({ feed, idx, onDetails, open, onOpen }: { feed: Feed; idx: number; onDetails: (f: Feed) => void; open: boolean; onOpen: (o: boolean) => void }) {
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

  return (
    <Shell open={open} onOpen={onOpen} live label={`Session de ${hhmm(feed.ts)} en cours`}>
      <Extras v={feed} onChange={(p) => saveFeed({ ...feed, ...p })} />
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
    </Shell>
  )
}
