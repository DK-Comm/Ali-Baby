import { useRef, useState } from 'react'
import { dayKey, newId } from '../model'
import { deleteMeasure, saveMeasure, State, setGrowthDockOpen } from '../store'
import { Shell } from '../components/Dock'
import { liveMeasures, Measure, measuredBy, Metric, MetricKey, METRICS, Point, series, trend } from './model'
import { Ruler } from './Ruler'
import { PERCENTILES, percentileOf, Sex, valueAt, WHO, zScore } from './who'

const W = 340
const frDate = (d: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) =>
  new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', opts)

const ageOf = (birth: string, date: string) => Math.round((new Date(`${date}T12:00:00`).getTime() - new Date(`${birth}T12:00:00`).getTime()) / 86400000)

/**
 * Courbe d'une mesure. Avec date de naissance et sexe : axe en âge, et percentiles OMS (P3 à P97) en repère.
 * Sinon : simple courbe dans le temps.
 */
const HOLD_MS = 500

function Curve({ pts, metric, birth, sex }: { pts: Point[]; metric: Metric; birth: string; sex: Sex | '' }) {
  const ref = useRef<HTMLDivElement>(null)
  const [hot, setHot] = useState<number | null>(null)
  const table = birth && sex ? WHO[metric.key][sex] : null
  const scale = metric.key === 'weightG' ? 1000 : 1 // tables OMS en kg, mesures en g
  if (!table && pts.length < 2)
    return <div className="muted">{pts.length ? 'La courbe apparaît à partir de deux mesures.' : 'Aucune mesure pour l’instant.'}</div>

  const H = table ? 190 : 120
  const L = 34
  const R = W - 44
  const T = 12
  const B = H - 22
  const dates = pts.map((p) => p.date)
  const xv = (p: Point) => (table ? ageOf(birth, p.date) : new Date(`${p.date}T12:00:00`).getTime())
  const xs = pts.map(xv)
  const x0 = table ? 0 : Math.min(...xs)
  const x1 = table ? Math.min(730, Math.max(60, (xs.length ? Math.max(...xs) : 0) + 21)) : Math.max(...xs)
  const lines = table
    ? PERCENTILES.map((pc) => {
        const out: [number, number][] = []
        for (let i = 0; i <= 40; i++) {
          const d = x0 + ((x1 - x0) * i) / 40
          const v = valueAt(table, d, pc.z)
          if (v != null) out.push([d, v * scale])
        }
        return { ...pc, out }
      })
    : []
  const all = [...pts.map((p) => p.value), ...lines.flatMap((l) => l.out.map((o) => o[1]))]
  const span = Math.max(...all) - Math.min(...all)
  const pad = table ? span * 0.04 : span * 0.15 || metric.step * 5
  const lo = Math.min(...all) - pad
  const hi = Math.max(...all) + pad
  const x = (v: number) => L + ((v - x0) / (x1 - x0 || 1)) * (R - L)
  const y = (v: number) => B - ((v - lo) / (hi - lo)) * (B - T)
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(xv(p))} ${y(p.value)}`).join('')
  const axisVal = (v: number) => (metric.key === 'weightG' ? (v / 1000).toFixed(1).replace('.', ',') : String(Math.round(v)))
  const yTicks = [lo + pad, (lo + hi) / 2, hi - pad]
  const monthStep = x1 > 400 ? 6 : x1 > 200 ? 3 : 1
  const xTicks: number[] = []
  if (table) for (let m = 0; m * 30.4375 <= x1; m += monthStep) xTicks.push(m)
  const move = (e: React.PointerEvent) => {
    if (!pts.length) return
    const r = ref.current!.getBoundingClientRect()
    const vx = ((e.clientX - r.left) / r.width) * W
    let best = 0
    pts.forEach((p, i) => {
      if (Math.abs(x(xv(p)) - vx) < Math.abs(x(xv(pts[best])) - vx)) best = i
    })
    setHot(best)
  }
  const k = ref.current ? ref.current.getBoundingClientRect().width / W : 1
  const last = pts[pts.length - 1]
  const pct = (p: Point) => {
    if (!table) return null
    const z = zScore(table, ageOf(birth, p.date), p.value / scale)
    return z == null ? null : Math.round(percentileOf(z))
  }
  return (
    <div className="chart" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${metric.label} : ${pts.length} mesures${table ? ', avec les percentiles OMS 3, 15, 50, 85 et 97' : ''}`}>
        {yTicks.map((v, i) => (
          <g key={i}>
            <line className="gridl" x1={L} x2={R} y1={y(v)} y2={y(v)} />
            <text className="axis" x={L - 4} y={y(v) + 3.5} textAnchor="end">{axisVal(v)}</text>
          </g>
        ))}
        {table ? (
          xTicks.map((m) => (
            <text key={m} className="axis" x={x(m * 30.4375)} y={H - 6} textAnchor={m === 0 ? 'start' : 'middle'}>{m === 0 ? 'naiss.' : `${m} m`}</text>
          ))
        ) : (
          <>
            <text className="axis" x={L} y={H - 6} textAnchor="start">{frDate(dates[0])}</text>
            <text className="axis" x={R} y={H - 6} textAnchor="end">{frDate(last.date)}</text>
          </>
        )}
        {lines.map((l) => (
          <g key={l.p}>
            <path className={`who${l.p === 50 ? ' mid' : ''}`} d={l.out.map((o, i) => `${i ? 'L' : 'M'}${x(o[0])} ${y(o[1])}`).join('')} />
            <text className="axis" x={R + 4} y={y(l.out[l.out.length - 1][1]) + 3.5}>P{l.p}</text>
          </g>
        ))}
        {pts.length > 1 && <path className="series" d={path} />}
        {pts.map((p, i) => <circle key={p.date} className="pt" cx={x(xv(p))} cy={y(p.value)} r={hot === i ? 6 : 4} />)}
        {!table && hot == null && pts.length > 0 && (
          <text className="lbl" x={x(xv(last)) + 7} y={y(last.value) + 4}>{metric.fmt(last.value).replace(` ${metric.unit}`, '')}</text>
        )}
        <rect x={0} y={0} width={W} height={B} fill="transparent" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHot(null)} />
      </svg>
      {hot != null && (
        <div className="tip" style={{ left: Math.min(Math.max(x(xv(pts[hot])) * k, 80), W * k - 80), top: y(pts[hot].value) * k - 8 }}>
          {frDate(pts[hot].date)} · {metric.fmt(pts[hot].value)}{pct(pts[hot]) != null ? ` · P${pct(pts[hot])}` : ''}
        </div>
      )}
      {table && (
        <div className="legend">
          <span><i />{metric.short.toLowerCase()} mesuré</span>
          <span><i className="ref" />percentiles OMS ({sex === 'F' ? 'filles' : 'garçons'})</span>
        </div>
      )}
    </div>
  )
}

function Entry({ s, sorted, date, setDate, metricKey: key, setKey, single, onOpen }: { s: State; sorted: Measure[]; date: string; setDate: (d: string) => void; metricKey: MetricKey; setKey: (k: MetricKey) => void; single: boolean; onOpen: (o: boolean) => void }) {
  const metric = METRICS.find((m) => m.key === key)!
  const pts = series(sorted, key)
  const today = dayKey(new Date())
  const existing = sorted.find((m) => m.date === date)
  // Mesure précédente : la dernière avant la date choisie (permet de saisir des mesures antérieures à l'appli).
  const before = pts.filter((p) => p.date < date)
  const prev = before.length ? before[before.length - 1].value : null
  const own = existing?.[key] ?? null
  const base = own ?? prev ?? (pts.length ? pts[pts.length - 1].value : metric.start)
  const [draft, setDraft] = useState<Partial<Record<MetricKey, number>>>({})
  const [byDraft, setBy] = useState<'pro' | 'home' | null>(null)
  const by = byDraft ?? measuredBy(existing, s.settings.birthDate)
  const value = draft[key] ?? base
  const save = () => {
    saveMeasure({
      ...(existing ?? { id: newId(), date, weightG: null, heightCm: null, headCm: null, author: s.profile?.name ?? '', updatedAt: '' }),
      [key]: value,
      by,
    })
    setDraft((d) => ({ ...d, [key]: undefined }))
    setBy(null)
  }
  const pick = (d: string) => {
    setDate(d && d <= today ? d : today)
    setDraft({})
    setBy(null)
  }
  const when = date === today ? 'aujourd’hui' : frDate(date, { day: 'numeric', month: 'short', year: '2-digit' })
  return (
    <Shell open={s.growthDockOpen} onOpen={onOpen} icon="⚖️" name="poids" label="Nouvelle mesure">
      <div className="side growth-dock">
        {single ? <h3 className="gr-single">{metric.label}</h3> : <div className="seg" role="tablist">
          {METRICS.map((m) => (
            <button key={m.key} role="tab" aria-selected={m.key === key} className={m.key === key ? 'on' : ''} onClick={() => setKey(m.key)}>{m.short}</button>
          ))}
        </div>}
        <label className="g-date">
          <span className="muted">Date de la mesure</span>
          <input type="date" value={date} max={today} min={s.settings.birthDate || undefined} onChange={(e) => pick(e.target.value)} />
          {date !== today && <button className="btn ghost sm" onClick={() => pick(today)}>Aujourd’hui</button>}
        </label>
        <div className="row between">
          <div className="big num">{metric.fmt(value)}</div>
          <div className="muted" style={{ textAlign: 'right' }}>
            {own != null ? `déjà saisie : ${metric.fmt(own)}` : prev != null ? `précédente : ${metric.fmt(prev)}` : 'première mesure'}
            {prev != null && value !== prev ? <><br />écart : {value > prev ? '+' : '−'}{metric.fmtDelta(Math.abs(value - prev))}</> : null}
          </div>
        </div>
        <Ruler metric={metric} value={value} onChange={(v) => setDraft((d) => ({ ...d, [key]: v }))} />
        <div className="row g-by">
          <span className="muted">Mesuré par</span>
          <div className="seg sm" role="radiogroup" aria-label="Mesuré par">
            <button role="radio" aria-checked={by === 'home'} className={by === 'home' ? 'on' : ''} onClick={() => setBy('home')}>Maison</button>
            <button role="radio" aria-checked={by === 'pro'} className={by === 'pro' ? 'on' : ''} onClick={() => setBy('pro')}>Professionnel</button>
          </div>
        </div>
        <button className="cta" onClick={save}>{own != null ? 'Corriger' : 'Enregistrer'} {metric.short.toLowerCase()} · {when}</button>
      </div>
    </Shell>
  )
}

export function Growth({ s, goSettings }: { s: State; goSettings: () => void }) {
  const sorted = liveMeasures(s.measures)
  const [date, setDate] = useState(() => dayKey(new Date()))
  const [key, setKey] = useState<MetricKey>('weightG')
  // Ouverte depuis une carte : seulement la réglette de cette mesure ; depuis la barre du bas : les 3 onglets.
  const [single, setSingle] = useState(false)
  const openDock = (o: boolean) => {
    if (o) setSingle(false)
    setGrowthDockOpen(o)
  }
  // Appui long (0,5 s) sur une carte : ouvre la saisie de cette mesure. Annulé si le doigt bouge (défilement).
  const [holding, setHolding] = useState<MetricKey | null>(null)
  const press = useRef<{ t: number; x: number; y: number } | null>(null)
  const stopHold = () => {
    if (press.current) window.clearTimeout(press.current.t)
    press.current = null
    setHolding(null)
  }
  const startHold = (k: MetricKey, x: number, y: number) => {
    stopHold()
    setHolding(k)
    press.current = {
      x,
      y,
      t: window.setTimeout(() => {
        press.current = null
        setHolding(null)
        navigator.vibrate?.(20)
        setKey(k)
        setSingle(true)
        setGrowthDockOpen(true)
      }, HOLD_MS),
    }
  }
  const moveHold = (x: number, y: number) => {
    const p = press.current
    if (p && Math.hypot(x - p.x, y - p.y) > 10) stopHold()
  }
  const { birthDate, sex } = s.settings
  const canRef = !!birthDate && !!sex
  const perDay = (m: Metric, v: number) => (m.key === 'weightG' ? `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v))} g/jour` : `${v >= 0 ? '+' : '−'}${Math.abs(v * 7).toFixed(1).replace('.', ',')} cm/sem.`)
  return (
    <>
      <div className="page">
        <div className="topbar">
          <div>
            <h1>Croissance</h1>
            <div className="sub">Poids, taille et périmètre crânien</div>
            <div className="muted gr-hint">Pour ajouter une mesure : appui long sur sa carte, ou la barre « Nouvelle mesure » en bas.</div>
          </div>
        </div>
        {!canRef && (
          <button className="note" style={{ textAlign: 'left' }} onClick={goSettings}>
            Pour afficher les courbes de référence OMS, renseigne {!birthDate ? 'la date de naissance' : ''}{!birthDate && !sex ? ' et ' : ''}{!sex ? 'le sexe' : ''} dans Réglages.
          </button>
        )}
        {METRICS.map((m) => {
          const pts = series(sorted, m.key)
          const t = trend(pts)
          const z = t && canRef ? zScore(WHO[m.key][sex as Sex], ageOf(birthDate, t.last.date), m.key === 'weightG' ? t.last.value / 1000 : t.last.value) : null
          return (
            <div
              key={m.key}
              className={`card gr-card${holding === m.key ? ' holding' : ''}`}
              onPointerDown={(e) => startHold(m.key, e.clientX, e.clientY)}
              onPointerMove={(e) => moveHold(e.clientX, e.clientY)}
              onPointerUp={stopHold}
              onPointerCancel={stopHold}
              onPointerLeave={stopHold}
              onContextMenu={(e) => e.preventDefault()}
            >
              {holding === m.key && <><i className="gr-hold-bar" /><span className="gr-hold-tip">Maintiens…</span></>}
              <h2>{m.label}</h2>
              {t && (
                <div className="row between" style={{ marginBottom: 8 }}>
                  <div className="big num">{m.fmt(t.last.value)}</div>
                  <div className="muted" style={{ textAlign: 'right' }}>
                    {frDate(t.last.date)}
                    {t.delta != null && <><br />{t.delta >= 0 ? '+' : '−'}{m.fmtDelta(Math.abs(t.delta))} en {t.days} j{t.perDay != null ? ` · ${perDay(m, t.perDay)}` : ''}</>}
                  </div>
                </div>
              )}
              {z != null && <div className="muted" style={{ marginBottom: 6 }}>Dernière mesure : {Math.round(percentileOf(z))}ᵉ percentile OMS</div>}
              <Curve pts={pts} metric={m} birth={birthDate} sex={sex} />
            </div>
          )
        })}
        <div className="card">
          <h2>Historique des mesures</h2>
          {sorted.length === 0 && <div className="muted">Règle la valeur sur la réglette en bas, puis « Enregistrer ».</div>}
          {sorted.length > 0 && <div className="muted" style={{ fontSize: 13, marginBottom: 6 }}>Appui sur une mesure pour la corriger. Pour une mesure ancienne, choisis sa date dans le bandeau.</div>}
          <div className="feeds">
            {[...sorted].reverse().map((m) => (
              <div
                key={m.id}
                className="feed measure"
                role="button"
                title="Modifier cette mesure"
                onClick={() => {
                  setDate(m.date)
                  setGrowthDockOpen(true)
                }}
              >
                <span className="time">{frDate(m.date, { day: 'numeric', month: 'short', year: '2-digit' })}</span>
                <span className="meta">
                  {METRICS.filter((x) => m[x.key] != null).map((x) => `${x.short} ${x.fmt(m[x.key] as number)}`).join(' · ')} · {m.author}
                  {measuredBy(m, birthDate) === 'pro' ? ' · 🩺 carnet' : ''}
                </span>
                <button className="step sm" aria-label={`Supprimer la mesure du ${frDate(m.date)}`} onClick={(e) => { e.stopPropagation(); if (confirm('Supprimer cette mesure ?')) deleteMeasure(m.id) }}>×</button>
              </div>
            ))}
          </div>
        </div>
      </div>
      <Entry s={s} sorted={sorted} date={date} setDate={setDate} metricKey={key} setKey={setKey} single={single} onOpen={openDock} />
    </>
  )
}
