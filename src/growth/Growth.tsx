import { useRef, useState } from 'react'
import { dayKey, newId } from '../model'
import { deleteMeasure, saveMeasure, State } from '../store'
import { liveMeasures, Measure, Metric, MetricKey, METRICS, Point, series, trend } from './model'
import { Ruler } from './Ruler'

const W = 340
const H = 120
const frDate = (d: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) =>
  new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', opts)

/** Courbe d'une mesure dans le temps (une série). */
function Curve({ pts, metric }: { pts: Point[]; metric: Metric }) {
  const ref = useRef<HTMLDivElement>(null)
  const [hot, setHot] = useState<number | null>(null)
  if (pts.length < 2) return <div className="muted">{pts.length ? 'La courbe apparaît à partir de deux mesures.' : 'Aucune mesure pour l’instant.'}</div>
  const t = (d: string) => new Date(`${d}T12:00:00`).getTime()
  const t0 = t(pts[0].date)
  const t1 = t(pts[pts.length - 1].date)
  const vals = pts.map((p) => p.value)
  const pad = (Math.max(...vals) - Math.min(...vals)) * 0.15 || metric.step * 5
  const lo = Math.min(...vals) - pad
  const hi = Math.max(...vals) + pad
  const x = (d: string) => 34 + ((t(d) - t0) / (t1 - t0 || 1)) * (W - 34 - 44)
  const y = (v: number) => H - 22 - ((v - lo) / (hi - lo)) * (H - 22 - 14)
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.date)} ${y(p.value)}`).join('')
  const move = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect()
    const vx = ((e.clientX - r.left) / r.width) * W
    let best = 0
    pts.forEach((p, i) => {
      if (Math.abs(x(p.date) - vx) < Math.abs(x(pts[best].date) - vx)) best = i
    })
    setHot(best)
  }
  const k = ref.current ? ref.current.getBoundingClientRect().width / W : 1
  const last = pts[pts.length - 1]
  return (
    <div className="chart" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${metric.label} : ${pts.length} mesures, dernière ${metric.fmt(last.value)}`}>
        {[lo + pad, hi - pad].map((v, i) => (
          <g key={i}>
            <line className="gridl" x1={34} x2={W - 44} y1={y(v)} y2={y(v)} />
            <text className="axis" x={30} y={y(v) + 3.5} textAnchor="end">{metric.key === 'weightG' ? (v / 1000).toFixed(1).replace('.', ',') : Math.round(v * 10) / 10}</text>
          </g>
        ))}
        <text className="axis" x={34} y={H - 5} textAnchor="start">{frDate(pts[0].date)}</text>
        <text className="axis" x={W - 44} y={H - 5} textAnchor="end">{frDate(last.date)}</text>
        <path className="series" d={path} />
        {pts.map((p, i) => <circle key={p.date} className="pt" cx={x(p.date)} cy={y(p.value)} r={hot === i ? 6 : 4} />)}
        {hot == null && <text className="lbl" x={x(last.date) + 7} y={y(last.value) + 4}>{metric.fmt(last.value).replace(` ${metric.unit}`, '')}</text>}
        <rect x={0} y={0} width={W} height={H - 18} fill="transparent" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHot(null)} />
      </svg>
      {hot != null && (
        <div className="tip" style={{ left: Math.min(Math.max(x(pts[hot].date) * k, 70), W * k - 70), top: y(pts[hot].value) * k - 8 }}>
          {frDate(pts[hot].date)} · {metric.fmt(pts[hot].value)}
        </div>
      )}
    </div>
  )
}

function Entry({ s, sorted }: { s: State; sorted: Measure[] }) {
  const [key, setKey] = useState<MetricKey>('weightG')
  const metric = METRICS.find((m) => m.key === key)!
  const pts = series(sorted, key)
  const base = pts.length ? pts[pts.length - 1].value : metric.start // on repart toujours de la dernière mesure
  const [draft, setDraft] = useState<Partial<Record<MetricKey, number>>>({})
  const value = draft[key] ?? base
  const today = dayKey(new Date())
  const existing = sorted.find((m) => m.date === today)
  const save = () => {
    saveMeasure({
      ...(existing ?? { id: newId(), date: today, weightG: null, heightCm: null, headCm: null, author: s.profile?.name ?? '', updatedAt: '' }),
      [key]: value,
    })
    setDraft((d) => ({ ...d, [key]: undefined }))
  }
  return (
    <div className="dock growth-dock">
      <div className="side">
        <div className="seg" role="tablist">
          {METRICS.map((m) => (
            <button key={m.key} role="tab" aria-selected={m.key === key} className={m.key === key ? 'on' : ''} onClick={() => setKey(m.key)}>{m.short}</button>
          ))}
        </div>
        <div className="row between">
          <div className="big num">{metric.fmt(value)}</div>
          <div className="muted" style={{ textAlign: 'right' }}>
            {pts.length ? `dernière : ${metric.fmt(base)}` : 'première mesure'}
            {value !== base && pts.length ? <><br />écart : {value > base ? '+' : '−'}{metric.fmt(Math.abs(Math.round((value - base) * 100) / 100))}</> : null}
          </div>
        </div>
        <Ruler metric={metric} value={value} onChange={(v) => setDraft((d) => ({ ...d, [key]: v }))} />
        <button className="cta" onClick={save}>Enregistrer {metric.short.toLowerCase()} · aujourd’hui</button>
      </div>
    </div>
  )
}

export function Growth({ s }: { s: State }) {
  const sorted = liveMeasures(s.measures)
  const perDay = (m: Metric, v: number) => (m.key === 'weightG' ? `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v))} g/jour` : `${v >= 0 ? '+' : '−'}${Math.abs(v * 7).toFixed(1).replace('.', ',')} cm/sem.`)
  return (
    <>
      <div className="page">
        <div className="topbar">
          <div>
            <h1>Croissance</h1>
            <div className="sub">Poids, taille et périmètre crânien</div>
          </div>
        </div>
        {METRICS.map((m) => {
          const pts = series(sorted, m.key)
          const t = trend(pts)
          return (
            <div key={m.key} className="card">
              <h2>{m.label}</h2>
              {t && (
                <div className="row between" style={{ marginBottom: 8 }}>
                  <div className="big num">{m.fmt(t.last.value)}</div>
                  <div className="muted" style={{ textAlign: 'right' }}>
                    {frDate(t.last.date)}
                    {t.delta != null && <><br />{t.delta >= 0 ? '+' : '−'}{m.fmt(Math.abs(t.delta))} en {t.days} j{t.perDay != null ? ` · ${perDay(m, t.perDay)}` : ''}</>}
                  </div>
                </div>
              )}
              <Curve pts={pts} metric={m} />
            </div>
          )
        })}
        <div className="card">
          <h2>Historique des mesures</h2>
          {sorted.length === 0 && <div className="muted">Règle la valeur sur la réglette en bas, puis « Enregistrer ».</div>}
          <div className="feeds">
            {[...sorted].reverse().map((m) => (
              <div key={m.id} className="feed measure">
                <span className="time">{frDate(m.date, { day: 'numeric', month: 'short', year: '2-digit' })}</span>
                <span className="meta">
                  {METRICS.filter((x) => m[x.key] != null).map((x) => `${x.short} ${x.fmt(m[x.key] as number)}`).join(' · ')} · {m.author}
                </span>
                <button className="step sm" aria-label={`Supprimer la mesure du ${frDate(m.date)}`} onClick={() => confirm('Supprimer cette mesure ?') && deleteMeasure(m.id)}>×</button>
              </div>
            ))}
          </div>
        </div>
      </div>
      <Entry s={s} sorted={sorted} />
    </>
  )
}
