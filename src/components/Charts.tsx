import { useRef, useState } from 'react'
import { hhmm, Row } from '../model'

const W = 340
const PL = 30
const PR = 5

const niceMax = (v: number): number => {
  if (v <= 0) return 100
  const p = Math.pow(10, Math.floor(Math.log10(v)))
  for (const m of [1, 1.5, 2, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p
  return 10 * p
}
const ticksFor = (max: number) => [0, max / 2, max]

interface Tip {
  x: number
  y: number
  text: string
}
const useTip = () => {
  const ref = useRef<HTMLDivElement>(null)
  const [tip, setTip] = useState<Tip | null>(null)
  /** Convertit une abscisse écran en abscisse viewBox. */
  const toVb = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect()
    return ((clientX - r.left) / r.width) * W
  }
  const show = (vx: number, vy: number, text: string) => {
    const r = ref.current!.getBoundingClientRect()
    const k = r.width / W
    setTip({ x: Math.min(Math.max(vx * k, 60), r.width - 60), y: vy * k - 8, text })
  }
  return { ref, tip, show, hide: () => setTip(null), toVb }
}

/** Journée : cumul bu au fil des heures (courbe en escalier) face à la dose recommandée. */
export function DayChart({ rows, target, nowH }: { rows: Row[]; target: number | null; nowH: number | null }) {
  const H = 150
  const top = 18
  const base = 125
  const { ref, tip, show, hide, toVb } = useTip()
  const [hot, setHot] = useState<number | null>(null)
  const total = rows.length ? rows[rows.length - 1].cumulMl : 0
  const max = niceMax(Math.max(total, target ?? 0) * 1.08)
  const x = (h: number) => PL + (h / 24) * (W - PL - PR)
  const y = (v: number) => base - (v / max) * (base - top)
  const hourOf = (r: Row) => {
    const d = new Date(r.ts)
    return d.getHours() + d.getMinutes() / 60
  }
  const pts = rows.map((r) => ({ r, px: x(hourOf(r)), py: y(r.cumulMl) }))
  const endX = x(nowH ?? 24)
  let d = `M${x(0)} ${base}`
  for (const p of pts) d += `H${p.px}V${p.py}`
  if (pts.length) d += `H${Math.max(endX, pts[pts.length - 1].px)}`
  const lastX = pts.length ? Math.max(endX, pts[pts.length - 1].px) : x(0)

  const onMove = (e: React.PointerEvent) => {
    if (!pts.length) return
    const vx = toVb(e.clientX)
    let best = 0
    pts.forEach((p, i) => {
      if (Math.abs(p.px - vx) < Math.abs(pts[best].px - vx)) best = i
    })
    const p = pts[best]
    setHot(best)
    show(p.px, p.py, `${hhmm(p.r.ts)} · ${p.r.bottleMl} ml · cumul ${p.r.cumulMl} ml`)
  }
  const leave = () => {
    hide()
    setHot(null)
  }
  return (
    <div className="chart" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Cumul du jour : ${total} ml`}>
        {ticksFor(max).map((t) => (
          <g key={t}>
            <line className="gridl" x1={PL} x2={W - PR} y1={y(t)} y2={y(t)} />
            <text className="axis" x={PL - 6} y={y(t) + 3.5} textAnchor="end">{Math.round(t)}</text>
          </g>
        ))}
        {[0, 6, 12, 18, 24].map((h) => (
          <text key={h} className="axis" x={x(h)} y={H - 7} textAnchor={h === 24 ? 'end' : h === 0 ? 'start' : 'middle'}>{h}h</text>
        ))}
        {target != null && (
          <>
            <line className="target" x1={PL} x2={W - PR} y1={y(target)} y2={y(target)} />
            <text className="axis" x={W - PR} y={y(target) - 5} textAnchor="end">dose {target} ml</text>
          </>
        )}
        {pts.length > 0 && (
          <>
            <path className="area" d={`${d}V${base}Z`} />
            <path className="series" d={d} />
            {nowH != null && <line className="now" x1={endX} x2={endX} y1={top} y2={base} />}
            {pts.map((p, i) => (
              <circle key={p.r.id} className="pt" cx={p.px} cy={p.py} r={hot === i ? 6 : 4} />
            ))}
            {hot == null && (
              <text className="lbl" x={Math.min(lastX + 5, W - 44)} y={y(total) - 6}>{total} ml</text>
            )}
          </>
        )}
        {pts.length === 0 && (
          <text className="axis" x={(W + PL) / 2} y={(top + base) / 2} textAnchor="middle">Aucun biberon enregistré</text>
        )}
        <rect x={PL} y={0} width={W - PL - PR} height={base} fill="transparent" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={leave} />
      </svg>
      {tip && <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
    </div>
  )
}

export interface BarItem {
  key: string
  label: string
  value: number
  target?: number | null
  dim?: boolean
  tip: string
}

/** Barres (une série) avec, en option, une cible par barre tracée en pointillés. */
export function BarChart({ items, height = 170, unit = 'ml' }: { items: BarItem[]; height?: number; unit?: string }) {
  const top = 22
  const base = height - 25
  const { ref, tip, show, hide, toVb } = useTip()
  const [hot, setHot] = useState<number | null>(null)
  const max = niceMax(Math.max(...items.map((i) => Math.max(i.value, i.target ?? 0)), 0) * 1.05)
  const n = Math.max(items.length, 1)
  const slot = (W - PL - PR) / n
  const bw = Math.max(1.5, Math.min(30, slot - 2))
  const y = (v: number) => base - (v / max) * (base - top)
  const cx = (i: number) => PL + slot * (i + 0.5)
  const every = Math.ceil(n / 8)
  const rr = Math.min(4, bw / 2)
  const bar = (i: number, v: number) => {
    const x0 = cx(i) - bw / 2
    const yy = Math.min(y(v), base - rr)
    return `M${x0} ${base}V${yy + rr}a${rr} ${rr} 0 0 1 ${rr} ${-rr}h${bw - 2 * rr}a${rr} ${rr} 0 0 1 ${rr} ${rr}V${base}z`
  }
  const maxI = items.reduce((b, it, i) => (it.value > (items[b]?.value ?? -1) ? i : b), 0)
  let tgt = ''
  items.forEach((it, i) => {
    if (it.target == null) return
    const prev = items[i - 1]?.target
    tgt += `${prev == null ? 'M' : 'L'}${PL + slot * i} ${y(it.target)}H${PL + slot * (i + 1)}`
  })
  const onMove = (e: React.PointerEvent) => {
    if (!items.length) return
    const i = Math.min(n - 1, Math.max(0, Math.floor((toVb(e.clientX) - PL) / slot)))
    setHot(i)
    show(cx(i), y(items[i].value), items[i].tip)
  }
  const leave = () => {
    hide()
    setHot(null)
  }
  return (
    <div className="chart" ref={ref}>
      <svg viewBox={`0 0 ${W} ${height}`} role="img">
        {ticksFor(max).map((t) => (
          <g key={t}>
            <line className="gridl" x1={PL} x2={W - PR} y1={y(t)} y2={y(t)} />
            <text className="axis" x={PL - 6} y={y(t) + 3.5} textAnchor="end">{Math.round(t)}</text>
          </g>
        ))}
        {items.map((it, i) =>
          it.value > 0 ? (
            <path key={it.key} className={`bar${it.dim ? ' dim' : ''}`} d={bar(i, it.value)} opacity={hot != null && hot !== i ? 0.55 : undefined} />
          ) : null,
        )}
        {tgt && <path className="target" d={tgt} fill="none" />}
        {items.map((it, i) =>
          i % every === 0 ? (
            <text key={it.key} className="axis" x={cx(i)} y={height - 8} textAnchor="middle">{it.label}</text>
          ) : null,
        )}
        {hot == null && items[maxI]?.value > 0 && n <= 31 && (
          <text className="lbl" x={cx(maxI)} y={y(items[maxI].value) - 5} textAnchor="middle">
            {Math.round(items[maxI].value)}
          </text>
        )}
        {items.length === 0 && (
          <text className="axis" x={(W + PL) / 2} y={(top + base) / 2} textAnchor="middle">Pas encore de données</text>
        )}
        <rect x={PL} y={0} width={W - PL - PR} height={base} fill="transparent" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={leave} />
      </svg>
      {tip && <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
      <span hidden>{unit}</span>
    </div>
  )
}
