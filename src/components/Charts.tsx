import { useRef, useState } from 'react'
import { fmtDur, hhmm, isOpen, Row } from '../model'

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
/**
 * Consommation du jour : un bâton par biberon, placé à son heure sur l'axe 0-24 h.
 * L'écart entre deux bâtons montre le temps réel entre les biberons (laps affiché entre eux).
 */
export function DayChart({ rows, target, nowH }: { rows: Row[]; target: number | null; nowH: number | null }) {
  const H = 200
  const top = 22
  const base = 138
  const { ref, tip, show, hide, toVb } = useTip()
  const [hot, setHot] = useState<number | null>(null)
  const total = rows.length ? rows[rows.length - 1].cumulMl : 0
  const vals = rows.map((r) => (isOpen(r) ? r.preparedMl ?? r.bottleMl : r.bottleMl))
  // Lait non bu (préparé − bu) en rouge en haut du bâton, pour les sessions terminées.
  const waste = rows.map((r) => (isOpen(r) ? 0 : Math.max(0, (r.preparedMl ?? r.bottleMl) - r.bottleMl)))
  const max = niceMax(Math.max(60, ...vals.map((v, i) => v + waste[i])) * 1.12)
  const x = (h: number) => PL + (h / 24) * (W - PL - PR)
  const y = (v: number) => base - (v / max) * (base - top)
  const hourOf = (r: Row) => {
    const d = new Date(r.ts)
    return d.getHours() + d.getMinutes() / 60
  }
  const bw = 12
  const bars = rows.map((r, i) => ({ r, i, cx: x(hourOf(r)), v: vals[i], w: waste[i], open: isOpen(r) }))
  const fmtLaps = (m: number) => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`

  const onMove = (e: React.PointerEvent) => {
    if (!bars.length) return
    const vx = toVb(e.clientX)
    let best = 0
    bars.forEach((p, i) => {
      if (Math.abs(p.cx - vx) < Math.abs(bars[best].cx - vx)) best = i
    })
    const p = bars[best]
    setHot(best)
    const laps = p.r.lapsMin != null ? ` · laps ${fmtLaps(p.r.lapsMin)}` : ''
    const sein = p.r.breastMin ? ` · sein ${fmtDur((p.r.breastL ?? p.r.breastMin * 60) + (p.r.breastR ?? 0))}` : ''
    const bib = p.v === 0 && p.r.breastMin && !p.open ? '' : ` · ${p.open ? `${p.v} ml prép.` : `${p.v} ml bu`}`
    const nb = p.w > 0 ? ` · ${p.w} ml non bu` : ''
    show(p.cx, y(Math.max(p.v + p.w, 1)), `${hhmm(p.r.ts)}${bib}${nb}${sein}${laps}`)
  }
  const leave = () => {
    hide()
    setHot(null)
  }
  return (
    <div className="chart" ref={ref}>
      <div className="chart-sum">
        <b className="num">{total} ml</b>
        <span className="muted">{target != null ? ` / ${target} ml recommandés` : ' aujourd’hui'}</span>
        {(rows.some((r) => r.breastMin > 0) || waste.some((w) => w > 0)) && (
          <span className="legend">
            <i className="lg-bib" /> biberon
            {rows.some((r) => r.breastMin > 0) && (
              <>
                <i className="lg-sein" /> sein
              </>
            )}
            {waste.some((w) => w > 0) && (
              <>
                <i className="lg-waste" /> non bu
              </>
            )}
          </span>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Biberons du jour : ${rows.length}, total ${total} ml`}>
        {ticksFor(max).map((t) => (
          <g key={t}>
            <line className="gridl" x1={PL} x2={W - PR} y1={y(t)} y2={y(t)} />
            <text className="axis" x={PL - 6} y={y(t) + 3.5} textAnchor="end">{Math.round(t)}</text>
          </g>
        ))}
        {/* repères horaires discrets : minuit, midi, minuit */}
        {[0, 6, 12, 18, 24].map((h) => (
          <line key={h} className="hour-t" x1={x(h)} x2={x(h)} y1={base} y2={base + 4} />
        ))}
        {nowH != null && <line className="now" x1={x(nowH)} x2={x(nowH)} y1={top} y2={base} />}
        {bars.map((p, i) => {
          const prev = bars[i - 1]
          const gap = prev ? p.cx - prev.cx : 0
          return (
            <g key={p.r.id}>
              {/* heure du biberon sous le bâton, laps sur la ligne d'en dessous, entre deux bâtons */}
              {/* heures en quinconce : une sur deux sur une 2e ligne, reliée au bâton par un trait */}
              {i % 2 === 1 && <line className="hr-l" x1={p.cx} x2={p.cx} y1={base + 2} y2={base + 19} />}
              <text className="axis hr-t" x={p.cx} y={base + (i % 2 ? 30 : 14)} textAnchor="middle">{hhmm(p.r.ts)}</text>
              {prev && p.r.lapsMin != null && gap > 22 && (
                <text className="axis laps-t" x={(prev.cx + p.cx) / 2} y={base + 50} textAnchor="middle">{fmtLaps(p.r.lapsMin)}</text>
              )}
              {(() => {
                // Sein en mauve : hauteur sur sa propre échelle (30 min = 60 % du graphe), à côté du biberon s'il y en a un.
                const bm = p.r.breastMin || 0
                const both = bm > 0 && p.v > 0
                const onlyBreast = bm > 0 && p.v === 0 && !p.open
                const dim = hot != null && hot !== i ? ' dim' : ''
                const bx = both ? p.cx - bw / 2 - 1 : p.cx
                const sy = base - (Math.min(bm, 30) / 30) * 0.6 * (base - top)
                const sx = both ? p.cx + bw / 2 + 1 : p.cx
                return (
                  <>
                    {!onlyBreast && (
                      <>
                        {p.w > 0 && (
                          <rect className={`bar waste${dim}`} x={bx - bw / 2} y={y(p.v + p.w)} width={bw} height={y(p.v) - y(p.v + p.w) + (p.v > 0 ? 3 : 0)} rx={3} />
                        )}
                        {p.v > 0 || p.open ? (
                          <rect className={`bar${p.open ? ' open' : ''}${dim}`} x={bx - bw / 2} y={y(p.v)} width={bw} height={Math.max(1, base - y(p.v))} rx={3} />
                        ) : null}
                        <text className="lbl" x={bx} y={y(p.v + p.w) - 5} textAnchor="middle">{p.v}</text>
                      </>
                    )}
                    {bm > 0 && (
                      <>
                        <rect className={`bar breast${dim}`} x={sx - bw / 2} y={sy} width={bw} height={Math.max(1, base - sy)} rx={3} />
                        <text className="lbl breast-t" x={sx} y={sy - 5} textAnchor="middle">{bm}'</text>
                      </>
                    )}
                  </>
                )
              })()}
            </g>
          )
        })}
        <line className="gridl" x1={PL} x2={W - PR} y1={base} y2={base} />
        {bars.length === 0 && (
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
