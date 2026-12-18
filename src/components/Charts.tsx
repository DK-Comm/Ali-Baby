import { useRef, useState } from 'react'
import { fmtDur, hhmm, isOpen, Row } from '../model'
import type { ChartView } from '../store'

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

/** Une prise de la journée : biberon (ml) ou tétée (minutes). Une session avec les deux donne deux prises. */
interface Item {
  r: Row
  kind: 'bib' | 'sein'
  v: number // ml bus (ou préparés si en cours) / minutes de sein
  w: number // ml non bus
  open: boolean
  h: number // heure décimale
  tip: string
}

const fmtLaps = (min: number) => {
  const m = Math.round(min)
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`
}

const itemsOf = (rows: Row[]): Item[] => {
  const out: Item[] = []
  for (const r of rows) {
    const d = new Date(r.ts)
    const h = d.getHours() + d.getMinutes() / 60
    const open = isOpen(r)
    const v = open ? r.preparedMl ?? r.bottleMl : r.bottleMl
    const w = open ? 0 : Math.max(0, (r.preparedMl ?? r.bottleMl) - r.bottleMl)
    const laps = r.lapsMin != null ? ` · laps ${fmtLaps(r.lapsMin)}` : ''
    if (v > 0 || (open && !r.breastMin)) out.push({ r, kind: 'bib', v, w, open, h, tip: `${hhmm(r.ts)} · ${open ? `${v} ml prép.` : `${v + w} prép. · ${w} non bu · ${v} ml bu`}${laps}` })
    if (r.breastMin > 0) {
      const sec = (r.breastL ?? r.breastMin * 60) + (r.breastR ?? 0)
      out.push({ r, kind: 'sein', v: r.breastMin, w: 0, open, h, tip: `${hhmm(r.ts)} · sein ${fmtDur(sec)}${laps}` })
    }
  }
  return out
}

const VIEWS: { id: ChartView; label: string }[] = [
  { id: 'frise', label: 'Frise' },
  { id: 'cols', label: 'Colonnes' },
  { id: 'axe', label: 'Heures' },
]

/**
 * Consommation du jour, en trois vues au choix (mémorisé sur ce téléphone) :
 * Frise (une ligne par prise, espacée selon le temps réel), Colonnes (régulières, heure sous chacune),
 * Heures (axe 0-24 h, biberons en bâtons et sein dans un couloir à sa vraie durée).
 */
export function DayChart({ rows, target, nowH, view, onView }: { rows: Row[]; target: number | null; nowH: number | null; view: ChartView; onView: (v: ChartView) => void }) {
  const total = rows.length ? rows[rows.length - 1].cumulMl : 0
  const items = itemsOf(rows)
  const hasSein = items.some((i) => i.kind === 'sein')
  const hasWaste = items.some((i) => i.w > 0)
  const wasted = items.reduce((a, i) => a + i.w, 0)
  return (
    <div className="chart">
      <div className="chart-sum">
        <b className="num">{total} ml</b>
        <span className="muted">{target != null ? ` / ${target} ml recommandés` : ' bus'}</span>
        {wasted > 0 && <span className="waste-sum num"> · {wasted} ml non bus</span>}
        <span className="legend">
          <i className="lg-bib" /> biberon
          {hasSein && (
            <>
              <i className="lg-sein" /> sein
            </>
          )}
          {hasWaste && (
            <>
              <i className="lg-waste" /> non bu
            </>
          )}
        </span>
      </div>
      <div className="seg chart-views" role="tablist" aria-label="Vue du graphe">
        {VIEWS.map((v) => (
          <button key={v.id} role="tab" aria-selected={view === v.id} className={view === v.id ? 'on' : ''} onClick={() => onView(v.id)}>
            {v.label}
          </button>
        ))}
      </div>
      {items.length === 0 ? (
        <div className="muted chart-empty">Aucun biberon enregistré</div>
      ) : view === 'cols' ? (
        <ColsView items={items} />
      ) : view === 'axe' ? (
        <AxeView items={items} nowH={nowH} />
      ) : (
        <FriseView items={items} />
      )}
    </div>
  )
}

/** Échelle commune : ml pour les biberons ; sein ramené sur la même hauteur (60 min = haut de l'échelle). */
const scaleOf = (items: Item[]) => niceMax(Math.max(60, ...items.filter((i) => i.kind === 'bib').map((i) => i.v + i.w)) * 1.05)
const seinH = (min: number, max: number) => (Math.min(min, 60) / 60) * max

/** A · Colonnes régulières : une colonne par prise, heure écrite à la verticale dessous. */
function ColsView({ items }: { items: Item[] }) {
  const { ref, tip, show, hide } = useTip()
  const [hot, setHot] = useState<number | null>(null)
  const top = 18
  const base = 140
  const H = base + 44
  const max = scaleOf(items)
  const y = (v: number) => base - (v / max) * (base - top)
  const cw = (W - PL - PR) / Math.max(items.length, 6)
  const bw = Math.min(22, cw * 0.66)
  return (
    <div className="chart-box" ref={ref} onPointerLeave={() => (hide(), setHot(null))}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Prises du jour en colonnes">
        {ticksFor(max).map((t) => (
          <g key={t}>
            <line className="gridl" x1={PL} x2={W - PR} y1={y(t)} y2={y(t)} />
            <text className="axis" x={PL - 6} y={y(t) + 3.5} textAnchor="end">{Math.round(t)}</text>
          </g>
        ))}
        {items.map((it, i) => {
          const cx = PL + cw * (i + 0.5)
          const v = it.kind === 'sein' ? seinH(it.v, max) : it.v
          const dim = hot != null && hot !== i ? ' dim' : ''
          const cls = it.kind === 'sein' ? ' breast' : it.open ? ' open' : ''
          return (
            <g key={i} onPointerDown={() => (setHot(i), show(cx, y(v + it.w), it.tip))}>
              {it.w > 0 && <rect className={`bar waste${dim}`} x={cx - bw / 2} y={y(v + it.w)} width={bw} height={y(v) - y(v + it.w) + 3} rx={3} />}
              <rect className={`bar${cls}${dim}`} x={cx - bw / 2} y={y(v)} width={bw} height={Math.max(1, base - y(v))} rx={3} />
              <text className={`lbl${it.kind === 'sein' ? ' breast-t' : ''}`} x={cx} y={y(v + it.w) - 4} textAnchor="middle">{it.kind === 'sein' ? `${it.v}'` : it.v}</text>
              <text className="axis hr-t" transform={`translate(${cx + 3.5},${base + 6}) rotate(-90)`} textAnchor="end">{hhmm(it.r.ts)}</text>
              <rect x={cx - cw / 2} y={0} width={cw} height={H} fill="transparent" />
            </g>
          )
        })}
        <line className="gridl" x1={PL} x2={W - PR} y1={base} y2={base} />
      </svg>
      {tip && <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
    </div>
  )
}

/** B · Frise verticale : une ligne par prise, de haut en bas, espacée selon le temps réel (laps dans les grands écarts). */
function FriseView({ items }: { items: Item[] }) {
  const X0 = 50
  const maxW = W - X0 - 52
  const max = scaleOf(items)
  const rowH = 19
  let yy = 4
  const rows = items.map((it, i) => {
    const prev = items[i - 1]
    const gapH = prev ? it.h - prev.h : 0
    const gap = prev ? Math.max(3, Math.min(30, gapH * 9)) : 0
    const laps = prev && gapH >= 1.5 ? { y: yy, h: gap, text: fmtLaps(gapH * 60) } : null
    yy += gap
    const row = { it, y: yy, laps, sameTime: !!prev && prev.r.id === it.r.id }
    yy += rowH
    return row
  })
  const H = yy + 4
  return (
    <div className="chart-box">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Prises du jour en frise">
        {rows.map(({ it, y, laps, sameTime }, i) => {
          const len = it.kind === 'sein' ? (seinH(it.v, max) / max) * maxW : (it.v / max) * maxW
          const wl = (it.w / max) * maxW
          const cls = it.kind === 'sein' ? ' breast' : it.open ? ' open' : ''
          return (
            <g key={i}>
              {laps && (
                <>
                  <line className="gridl" x1={X0} x2={X0} y1={laps.y} y2={laps.y + laps.h} strokeDasharray="2 3" />
                  <text className="axis laps-t" x={X0 - 8} y={laps.y + laps.h / 2 + 3.5} textAnchor="end">⏱ {laps.text}</text>
                </>
              )}
              {!sameTime && <text className="axis fr-t" x={X0 - 8} y={y + 13} textAnchor="end">{hhmm(it.r.ts)}</text>}
              <rect className={`bar${cls}`} x={X0} y={y + 3} width={Math.max(3, len)} height={13} rx={4} />
              {wl > 0 && <rect className="bar waste" x={X0 + len - 3} y={y + 3} width={wl + 3} height={13} rx={4} />}
              <text className={`lbl${it.kind === 'sein' ? ' breast-t' : ''}`} x={X0 + len + wl + 6} y={y + 14}>
                {it.kind === 'sein' ? `${it.v}'` : `${it.v} ml${it.open ? ' prép.' : ''}`}
                {it.w > 0 && <tspan className="waste-t"> +{it.w}</tspan>}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

/** C · Axe des heures 0-24 h : biberons en bâtons à leur heure, sein dans un couloir à sa vraie durée. */
function AxeView({ items, nowH }: { items: Item[]; nowH: number | null }) {
  const { ref, tip, show, hide } = useTip()
  const [hot, setHot] = useState<number | null>(null)
  const top = 18
  const base = 118
  const lane = base + 16
  const H = lane + 62
  const max = scaleOf(items)
  const x = (h: number) => PL + (h / 24) * (W - PL - PR - 6)
  const y = (v: number) => base - (v / max) * (base - top)
  const bib = items.filter((i) => i.kind === 'bib')
  const sein = items.filter((i) => i.kind === 'sein')
  // Étiquettes du sein trop proches : alternées sur deux lignes.
  let lastX = -99
  let row = 0
  const seinLbl = sein.map((it) => {
    const cx = x(it.h) + Math.max(4, (it.v / 60) * ((W - PL - PR) / 24)) / 2
    row = cx - lastX < 18 ? 1 - row : 0
    lastX = cx
    return { cx, row }
  })
  let lastB = -99
  let rowB = 0
  return (
    <div className="chart-box" ref={ref} onPointerLeave={() => (hide(), setHot(null))}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Prises du jour sur l'axe des heures">
        {ticksFor(max).map((t) => (
          <g key={t}>
            <line className="gridl" x1={PL} x2={W - PR} y1={y(t)} y2={y(t)} />
            <text className="axis" x={PL - 6} y={y(t) + 3.5} textAnchor="end">{Math.round(t)}</text>
          </g>
        ))}
        {nowH != null && <line className="now" x1={x(nowH)} x2={x(nowH)} y1={top} y2={lane + 20} />}
        {bib.map((it, i) => {
          const cx = x(it.h)
          const dim = hot != null && hot !== i ? ' dim' : ''
          rowB = cx - lastB < 16 ? 1 - rowB : 0
          lastB = cx
          return (
            <g key={i} onPointerDown={() => (setHot(i), show(cx, y(it.v + it.w), it.tip))}>
              {it.w > 0 && <rect className={`bar waste${dim}`} x={cx - 5} y={y(it.v + it.w)} width={10} height={y(it.v) - y(it.v + it.w) + 3} rx={3} />}
              <rect className={`bar${it.open ? ' open' : ''}${dim}`} x={cx - 5} y={y(it.v)} width={10} height={Math.max(1, base - y(it.v))} rx={3} />
              <text className="lbl" x={cx} y={y(it.v + it.w) - 4 - rowB * 11} textAnchor="middle">{it.v}</text>
              <rect x={cx - 8} y={0} width={16} height={base} fill="transparent" />
            </g>
          )
        })}
        <line className="gridl" x1={PL} x2={W - PR} y1={base} y2={base} />
        {sein.length > 0 && (
          <>
            <text className="breast-t lane-t" x={PL} y={lane - 3}>SEIN</text>
            <rect className="lane" x={PL} y={lane + 2} width={W - PL - PR} height={16} rx={4} />
          </>
        )}
        {sein.map((it, i) => {
          const x0 = x(it.h)
          const w = Math.max(4, (it.v / 60) * ((W - PL - PR) / 24))
          return (
            <g key={i} onPointerDown={() => show(x0 + w / 2, lane, it.tip)}>
              <rect className="bar breast" x={x0} y={lane + 4} width={w} height={12} rx={3} />
              <text className="lbl breast-t" x={seinLbl[i].cx} y={lane + 30 + seinLbl[i].row * 11} textAnchor="middle">{it.v}'</text>
              <rect x={x0 - 4} y={lane} width={w + 8} height={40} fill="transparent" />
            </g>
          )
        })}
        {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => (
          <g key={h}>
            <line className="hour-t" x1={x(h)} x2={x(h)} y1={base} y2={base + 4} />
            <text className="axis" x={x(h)} y={H - 4} textAnchor="middle">{String(h % 24).padStart(2, '0')}h</text>
          </g>
        ))}
      </svg>
      {tip && <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
    </div>
  )
}

export interface BarItem {
  key: string
  label: string
  value: number
  extra?: number // lait non bu, empilé en rouge au-dessus de la barre
  target?: number | null
  dim?: boolean
  tip: string
}

/** Barres (une série) avec, en option, une cible par barre tracée en pointillés. */
export function BarChart({ items, height = 170, unit = 'ml', tone }: { items: BarItem[]; height?: number; unit?: string; tone?: 'breast' }) {
  const top = 22
  const base = height - 25
  const { ref, tip, show, hide, toVb } = useTip()
  const [hot, setHot] = useState<number | null>(null)
  const max = niceMax(Math.max(...items.map((i) => Math.max(i.value + (i.extra ?? 0), i.target ?? 0)), 0) * 1.05)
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
    show(cx(i), y(items[i].value + (items[i].extra ?? 0)), items[i].tip)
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
          it.extra ? (
            <path key={`x${it.key}`} className={`bar waste${it.dim ? ' dim' : ''}`} d={bar(i, it.value + it.extra)} opacity={hot != null && hot !== i ? 0.55 : undefined} />
          ) : null,
        )}
        {items.map((it, i) =>
          it.value > 0 ? (
            <path key={it.key} className={`bar${tone ? ` ${tone}` : ''}${it.dim ? ' dim' : ''}`} d={bar(i, it.value)} opacity={hot != null && hot !== i ? 0.55 : undefined} />
          ) : null,
        )}
        {tgt && <path className="target" d={tgt} fill="none" />}
        {items.map((it, i) =>
          i % every === 0 ? (
            <text key={it.key} className="axis" x={cx(i)} y={height - 8} textAnchor="middle">{it.label}</text>
          ) : null,
        )}
        {hot == null && items[maxI]?.value > 0 && n <= 31 && (
          <text className="lbl" x={cx(maxI)} y={y(items[maxI].value + (items[maxI].extra ?? 0)) - 5} textAnchor="middle">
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

/* ------------------------------------------------------------------ */
/* Période (semaine, mois, tout) : biberon + sein fusionnés, 3 vues.   */
/* ------------------------------------------------------------------ */

export interface PDay {
  key: string
  label: string // libellé court de l'axe
  long: string // date pour l'infobulle
  ml: number // bu
  waste: number // non bu
  reco: number | null
  count: number
  bMin: number // minutes de sein
  bN: number // tétées
  ev: { h: number; ml: number; bMin: number }[] // prises du jour (heure décimale)
  today: boolean
}

const minTxt = (m: number) => {
  const r = Math.round(m)
  return r < 60 ? `${r} min` : `${Math.floor(r / 60)} h ${String(r % 60).padStart(2, '0')}`
}
const dayTip = (d: PDay) =>
  `${d.long} · ${d.ml + d.waste} prép. · ${d.waste} non bu · ${d.ml} ml bu${d.reco ? ` / dose ${d.reco}` : ''}${d.bN ? ` · sein ${minTxt(d.bMin)} (${d.bN})` : ''}`

export function PeriodChart({ days, view, onView }: { days: PDay[]; view: ChartView; onView: (v: ChartView) => void }) {
  const hasSein = days.some((d) => d.bMin > 0)
  const hasWaste = days.some((d) => d.waste > 0)
  const empty = !days.some((d) => d.ml > 0 || d.bMin > 0)
  return (
    <div className="chart">
      <div className="chart-sum">
        <span className="legend">
          {hasWaste && (<><i className="lg-waste" /> non bu </>)}
          <i className="lg-bib" /> bu
          {hasSein && (<><i className="lg-sein" /> sein</>)}
        </span>
      </div>
      <div className="seg chart-views" role="tablist" aria-label="Vue du graphe">
        {VIEWS.map((v) => (
          <button key={v.id} role="tab" aria-selected={view === v.id} className={view === v.id ? 'on' : ''} onClick={() => onView(v.id)}>
            {v.label}
          </button>
        ))}
      </div>
      {empty ? (
        <div className="muted chart-empty">Aucune donnée sur la période</div>
      ) : view === 'cols' ? (
        <PCols days={days} />
      ) : view === 'axe' ? (
        <PHours days={days} />
      ) : (
        <PFrise days={days} />
      )}
    </div>
  )
}

/** Colonnes : une colonne par jour (bu + non bu empilé), barre mauve du sein à droite, échelle de droite en minutes. */
function PCols({ days }: { days: PDay[] }) {
  const H = 190, top = 14, base = H - 24, PRR = 30
  const { ref, tip, show, hide, toVb } = useTip()
  const [hot, setHot] = useState<number | null>(null)
  const max = niceMax(Math.max(...days.map((d) => Math.max(d.ml + d.waste, d.reco ?? 0)), 0) * 1.05)
  const bmax = niceMax(Math.max(...days.map((d) => d.bMin), 0) * 1.05)
  const hasSein = days.some((d) => d.bMin > 0)
  const n = Math.max(days.length, 1)
  const slot = (W - PL - PRR) / n
  const bw = Math.max(1.5, Math.min(22, slot * (hasSein ? 0.55 : 0.8)))
  const sw = Math.max(1, Math.min(10, slot * 0.28))
  const y = (v: number) => base - (v / max) * (base - top)
  const yb = (v: number) => base - (v / bmax) * (base - top)
  const cx = (i: number) => PL + slot * (i + 0.5) - (hasSein ? sw / 2 + 0.5 : 0)
  const every = Math.ceil(n / 8)
  let tgt = ''
  days.forEach((d, i) => {
    if (d.reco == null) return
    tgt += `${days[i - 1]?.reco == null ? 'M' : 'L'}${PL + slot * i} ${y(d.reco)}H${PL + slot * (i + 1)}`
  })
  const onMove = (e: React.PointerEvent) => {
    const i = Math.min(n - 1, Math.max(0, Math.floor((toVb(e.clientX) - PL) / slot)))
    setHot(i)
    show(PL + slot * (i + 0.5), Math.min(y(days[i].ml + days[i].waste), yb(days[i].bMin)), dayTip(days[i]))
  }
  return (
    <div className="chart-box" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img">
        {ticksFor(max).map((t, k) => (
          <g key={t}>
            <line className="gridl" x1={PL} x2={W - PRR} y1={y(t)} y2={y(t)} />
            <text className="axis" x={PL - 6} y={y(t) + 3.5} textAnchor="end">{Math.round(t)}</text>
            {hasSein && <text className="axis sein-t" x={W - PRR + 4} y={y(t) + 3.5}>{Math.round(ticksFor(bmax)[k])}′</text>}
          </g>
        ))}
        {days.map((d, i) => {
          const op = hot != null && hot !== i ? 0.5 : undefined
          const dim = d.today ? ' dim' : ''
          return (
            <g key={d.key} opacity={op}>
              {d.waste > 0 && <rect className={`bar waste${dim}`} x={cx(i) - bw / 2} y={y(d.ml + d.waste)} width={bw} height={y(d.ml) - y(d.ml + d.waste) + 2} rx={2} />}
              {d.ml > 0 && <rect className={`bar${dim}`} x={cx(i) - bw / 2} y={y(d.ml)} width={bw} height={base - y(d.ml)} rx={2} />}
              {d.bMin > 0 && <rect className={`bar breast${dim}`} x={cx(i) + bw / 2 + 1} y={yb(d.bMin)} width={sw} height={base - yb(d.bMin)} rx={2} />}
            </g>
          )
        })}
        {tgt && <path className="target" d={tgt} fill="none" />}
        {days.map((d, i) => (i % every === 0 ? <text key={d.key} className="axis" x={PL + slot * (i + 0.5)} y={H - 8} textAnchor="middle">{d.label}</text> : null))}
        <rect x={PL} y={0} width={W - PL - PRR} height={base} fill="transparent" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => { hide(); setHot(null) }} />
      </svg>
      {tip && <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
    </div>
  )
}

/** Frise : une ligne par jour, barre bu + non bu, barre mauve du sein dessous, valeurs à droite. */
const upToToday = (days: PDay[]) => {
  const i = days.findIndex((d) => d.today)
  return i < 0 ? days : days.slice(0, i + 1)
}

function PFrise({ days }: { days: PDay[] }) {
  const rows = upToToday(days).reverse()
  const RH = 26, PLL = 46, PRR = 92, top = 4
  const H = top + rows.length * RH + 4
  const { ref, tip, show, hide } = useTip()
  const max = Math.max(...days.map((d) => d.ml + d.waste), 1)
  const bmax = Math.max(...days.map((d) => d.bMin), 1)
  const len = W - PLL - PRR
  return (
    <div className="chart-box" ref={ref} onPointerLeave={hide}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img">
        {rows.map((d, i) => {
          const y0 = top + i * RH
          const wml = (d.ml / max) * len, ww = (d.waste / max) * len, wb = (d.bMin / bmax) * len
          return (
            <g key={d.key} opacity={d.today ? 0.75 : undefined} onPointerDown={() => show(PLL + len / 2, y0 + 2, dayTip(d))} onPointerMove={() => show(PLL + len / 2, y0 + 2, dayTip(d))}>
              <rect x={0} y={y0} width={W} height={RH} fill="transparent" />
              <text className="axis" x={PLL - 6} y={y0 + 13} textAnchor="end">{d.label}</text>
              {d.ml > 0 && <rect className="bar" x={PLL} y={y0 + 3} width={Math.max(2, wml)} height={11} rx={3} />}
              {d.waste > 0 && <rect className="bar waste" x={PLL + wml - 2} y={y0 + 3} width={ww + 2} height={11} rx={3} />}
              {d.bMin > 0 && <rect className="bar breast" x={PLL} y={y0 + 16} width={Math.max(2, wb)} height={5} rx={2} />}
              <text className="fr-v num" x={W - PRR + 6} y={y0 + 12}>{d.ml ? `${d.ml} ml` : '—'}</text>
              {d.bMin > 0 && <text className="fr-v sein-t num" x={W - PRR + 6} y={y0 + 22}>{minTxt(d.bMin)}</text>}
            </g>
          )
        })}
      </svg>
      {tip && <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
    </div>
  )
}

/** Heures : une ligne par jour sur 0-24 h, un point bleu par biberon (taille selon la quantité), un trait mauve par tétée. */
function PHours({ days }: { days: PDay[] }) {
  const rows = upToToday(days).reverse()
  const RH = rows.length > 14 ? 16 : 24, PLL = 46, PRR = 8, top = 16
  const H = top + rows.length * RH + 4
  const { ref, tip, show, hide } = useTip()
  const len = W - PLL - PRR
  const x = (h: number) => PLL + (h / 24) * len
  const maxMl = Math.max(...days.flatMap((d) => d.ev.map((e) => e.ml)), 1)
  return (
    <div className="chart-box" ref={ref} onPointerLeave={hide}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img">
        {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => (
          <g key={h}>
            <line className="gridl" x1={x(h)} x2={x(h)} y1={top - 2} y2={H - 2} />
            <text className="axis" x={x(h)} y={10} textAnchor="middle">{h}h</text>
          </g>
        ))}
        {rows.map((d, i) => {
          const yc = top + i * RH + RH / 2
          return (
            <g key={d.key} onPointerDown={() => show(PLL + len / 2, yc - RH / 2, dayTip(d))} onPointerMove={() => show(PLL + len / 2, yc - RH / 2, dayTip(d))}>
              <rect x={0} y={yc - RH / 2} width={W} height={RH} fill="transparent" />
              <text className="axis" x={PLL - 6} y={yc + 3.5} textAnchor="end">{d.label}</text>
              {d.ev.map((e, k) =>
                e.bMin > 0 ? (
                  <rect key={`b${k}`} className="bar breast" x={x(e.h)} y={yc - 2} width={Math.max(2, x(Math.min(24, e.h + e.bMin / 60)) - x(e.h))} height={4} rx={2} />
                ) : null,
              )}
              {d.ev.map((e, k) => (e.ml > 0 ? <circle key={`m${k}`} className="dot" cx={x(e.h)} cy={yc} r={1.8 + 3.4 * Math.sqrt(e.ml / maxMl)} /> : null))}
            </g>
          )
        })}
      </svg>
      {tip && <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
    </div>
  )
}
