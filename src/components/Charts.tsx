import { useRef, useState } from 'react'
import { fmtDur, fmtMin, fmtMl, hhmm, isOpen, Row } from '../model'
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
  tone?: 'waste' | 'breast' // série seule : couleur de la barre
  min?: boolean // valeur en minutes (sein)
}

export type Only = 'bib' | 'waste' | 'sein'
/** Ne garde qu'une série. Hors vue Heures, le sein devient une barre en minutes sur sa propre échelle. */
const filterItems = (items: Item[], only: Only | undefined, view: ChartView): Item[] => {
  if (!only) return items
  if (only === 'bib') return items.filter((i) => i.kind === 'bib').map((i) => ({ ...i, w: 0 }))
  if (only === 'waste') return items.filter((i) => i.kind === 'bib' && i.w > 0).map((i) => ({ ...i, v: i.w, w: 0, open: false, tone: 'waste' as const, tip: `${hhmm(i.r.ts)} · ${i.w} ml non bu` }))
  const sein = items.filter((i) => i.kind === 'sein')
  return view === 'axe' ? sein : sein.map((i) => ({ ...i, kind: 'bib' as const, tone: 'breast' as const, min: true }))
}
const valTxt = (it: Item, ml = false) => (it.kind === 'sein' || it.min ? fmtMin(it.v) : ml ? `${it.v} ml${it.open ? ' prép.' : ''}` : `${it.v}`)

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
    if (v > 0 || w > 0 || (open && !r.breastMin)) out.push({ r, kind: 'bib', v, w, open, h, tip: `${hhmm(r.ts)} · ${open ? `${v} ml prép.` : `${v + w} prép. · ${w} non bu · ${v} ml bu`}${laps}` })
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
export function DayChart({ rows, target, nowH, view, onView, only }: { rows: Row[]; target: number | null; nowH: number | null; view: ChartView; onView: (v: ChartView) => void; only?: Only }) {
  const total = rows.length ? rows[rows.length - 1].cumulMl : 0
  const all = itemsOf(rows)
  const items = filterItems(all, only, view)
  // Biberon et non bu partagent la même échelle (celle des biberons), pour comparer les deux cartes.
  const shared = only === 'bib' || only === 'waste' ? niceMax(Math.max(1, ...all.filter((i) => i.kind === 'bib').map((i) => Math.max(i.v, i.w))) * 1.05) : undefined
  const hasSein = all.some((i) => i.kind === 'sein')
  const hasWaste = all.some((i) => i.w > 0)
  const wasted = all.reduce((a, i) => a + i.w, 0)
  const seinMin = all.filter((i) => i.kind === 'sein').reduce((a, i) => a + i.v, 0)
  return (
    <div className="chart">
      <div className="chart-sum">
        {only === 'sein' ? (
          <b className="num breast-t">{fmtMin(seinMin)} <span className="muted">de sein</span></b>
        ) : only === 'waste' ? (
          <b className="num waste-sum">{wasted} ml <span className="muted">non bus</span></b>
        ) : (
          <>
            <b className="num">{fmtMl(total)}</b>
            <span className="muted">{target != null ? ` / ${target} ml recommandés` : ' bus'}</span>
            {wasted > 0 && only !== 'bib' && <span className="waste-sum num"> · {wasted} ml non bus</span>}
          </>
        )}
        {!only && <span className="legend">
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
        </span>}
      </div>
      <div className="seg chart-views" role="tablist" aria-label="Vue du graphe">
        {VIEWS.map((v) => (
          <button key={v.id} role="tab" aria-selected={view === v.id} className={view === v.id ? 'on' : ''} onClick={() => onView(v.id)}>
            {v.label}
          </button>
        ))}
      </div>
      {items.length === 0 ? (
        <div className="muted chart-empty">{only === 'sein' ? 'Aucune tétée ce jour' : only === 'waste' ? 'Aucun lait non bu ce jour' : 'Aucun biberon enregistré'}</div>
      ) : view === 'cols' ? (
        <ColsView items={items} fixed={shared} />
      ) : view === 'axe' ? (
        <AxeView items={items} nowH={nowH} fixed={shared} />
      ) : (
        <FriseView items={items} fixed={shared} />
      )}
    </div>
  )
}

/** Échelle commune : ml pour les biberons ; sein ramené sur la même hauteur (60 min = haut de l'échelle). */
const scaleOf = (items: Item[]) => niceMax(Math.max(items.some((i) => i.min || i.tone === 'waste') ? 1 : 60, ...items.filter((i) => i.kind === 'bib').map((i) => i.v + i.w)) * 1.05)
const seinH = (min: number, max: number) => (Math.min(min, 60) / 60) * max

/** A · Colonnes régulières : une colonne par prise, heure écrite à la verticale dessous. */
function ColsView({ items, fixed }: { items: Item[]; fixed?: number }) {
  const { ref, tip, show, hide } = useTip()
  const [hot, setHot] = useState<number | null>(null)
  const top = 18
  const base = 140
  const H = base + 44
  const max = fixed ?? scaleOf(items)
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
          const cls = it.kind === 'sein' || it.tone === 'breast' ? ' breast' : it.tone === 'waste' ? ' waste' : it.open ? ' open' : ''
          return (
            <g key={i} onPointerDown={() => (setHot(i), show(cx, y(v + it.w), it.tip))}>
              {it.w > 0 && <rect className={`bar waste${dim}`} x={cx - bw / 2} y={y(v + it.w)} width={bw} height={y(v) - y(v + it.w) + 3} rx={3} />}
              <rect className={`bar${cls}${dim}`} x={cx - bw / 2} y={y(v)} width={bw} height={Math.max(1, base - y(v))} rx={3} />
              <text className={`lbl${it.kind === 'sein' || it.min ? ' breast-t' : it.tone === 'waste' ? ' waste-t' : ''}`} x={cx} y={y(v + it.w) - 4} textAnchor="middle">{valTxt(it)}</text>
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

/** B · Frise verticale : une ligne par prise, de haut en bas, espacée selon le temps réel (laps entre chaque prise). */
function FriseView({ items, fixed }: { items: Item[]; fixed?: number }) {
  const X0 = 50
  const maxW = W - X0 - 52
  const max = fixed ?? scaleOf(items)
  const rowH = 19
  let yy = 4
  const rows = items.map((it, i) => {
    const prev = items[i - 1]
    const same = !!prev && prev.r.id === it.r.id
    const gapMin = prev ? Math.round((new Date(it.r.ts).getTime() - new Date(prev.r.ts).getTime()) / 60000) : 0
    // Un laps entre chaque prise de la carte (place minimale pour l'écrire), espacé selon le temps réel.
    const gap = !prev ? 0 : same ? 3 : Math.max(15, Math.min(30, (gapMin / 60) * 9))
    const laps = prev && !same && gapMin > 0 ? { y: yy, h: gap, text: fmtLaps(gapMin) } : null
    yy += gap
    const row = { it, y: yy, laps, sameTime: same }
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
          const cls = it.kind === 'sein' || it.tone === 'breast' ? ' breast' : it.tone === 'waste' ? ' waste' : it.open ? ' open' : ''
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
              <text className={`lbl${it.kind === 'sein' || it.min ? ' breast-t' : it.tone === 'waste' ? ' waste-t' : ''}`} x={X0 + len + wl + 6} y={y + 14}>
                {valTxt(it, true)}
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
function AxeView({ items, nowH, fixed }: { items: Item[]; nowH: number | null; fixed?: number }) {
  const { ref, tip, show, hide } = useTip()
  const [hot, setHot] = useState<number | null>(null)
  const bib = items.filter((i) => i.kind === 'bib')
  // Sein seul : pas de zone des biberons, juste le couloir.
  const top = 18
  const base = bib.length ? 118 : 4
  const lane = base + 16
  const H = lane + 62
  const max = fixed ?? scaleOf(items)
  const x = (h: number) => PL + (h / 24) * (W - PL - PR - 6)
  const y = (v: number) => base - (v / max) * (base - top)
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
        {bib.length > 0 && ticksFor(max).map((t) => (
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
              <rect className={`bar${it.tone === 'waste' ? ' waste' : it.open ? ' open' : ''}${dim}`} x={cx - 5} y={y(it.v)} width={10} height={Math.max(1, base - y(it.v))} rx={3} />
              <text className={`lbl${it.tone === 'waste' ? ' waste-t' : ''}`} x={cx} y={y(it.v + it.w) - 4 - rowB * 11} textAnchor="middle">{it.v}</text>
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
              <text className="lbl breast-t" x={seinLbl[i].cx} y={lane + 30 + seinLbl[i].row * 11} textAnchor="middle">{fmtMin(it.v)}</text>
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
/* Période (semaine, mois, tout) : une ligne / colonne par jour, 3 vues. */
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
  ev: { h: number; ml: number; w: number; bMin: number }[] // prises du jour (heure décimale)
  today: boolean
}

/** Une série par jour, prête à dessiner : barre principale, non bu empilé, sein en barre d'appoint. */
interface Ser {
  d: PDay
  main: number
  extra: number
  side: number
  tip: string
}
interface Mode {
  tone: '' | ' waste' | ' breast'
  min: boolean // la barre principale est en minutes
  side: boolean // sein dessiné à côté (graphe combiné)
  val: (n: number) => string
  dot: (e: PDay['ev'][number]) => number
  seg: boolean // tétées dessinées en vue Heures
}

const MODES: Record<'all' | Only, Mode> = {
  all: { tone: '', min: false, side: true, val: (n) => `${n} ml`, dot: (e) => e.ml, seg: true },
  bib: { tone: '', min: false, side: false, val: (n) => `${n} ml`, dot: (e) => e.ml, seg: false },
  waste: { tone: ' waste', min: false, side: false, val: (n) => `${n} ml`, dot: (e) => e.w, seg: false },
  sein: { tone: ' breast', min: true, side: false, val: (n) => fmtMin(n), dot: () => 0, seg: true },
}

const sersOf = (days: PDay[], only?: Only): Ser[] =>
  days.map((d) => {
    const sein = d.bN ? ` · sein ${fmtMin(d.bMin)} (${d.bN})` : ''
    if (only === 'bib') return { d, main: d.ml, extra: 0, side: 0, tip: `${d.long} · ${d.ml} ml bus · ${d.count} bib.` }
    if (only === 'waste') return { d, main: d.waste, extra: 0, side: 0, tip: `${d.long} · ${d.waste} ml non bus sur ${d.ml + d.waste} préparés` }
    if (only === 'sein') return { d, main: d.bMin, extra: 0, side: 0, tip: d.bN ? `${d.long} · ${fmtMin(d.bMin)} de sein · ${d.bN} tétée${d.bN > 1 ? 's' : ''}` : `${d.long} · pas de tétée` }
    return { d, main: d.ml, extra: d.waste, side: d.bMin, tip: `${d.long} · ${d.ml + d.waste} prép. · ${d.waste} non bu · ${d.ml} ml bu${d.reco ? ` / dose ${d.reco}` : ''}${sein}` }
  })

export function PeriodChart({ days, view, onView, only }: { days: PDay[]; view: ChartView; onView: (v: ChartView) => void; only?: Only }) {
  const mode = MODES[only ?? 'all']
  const sers = sersOf(days, only)
  const same = only === 'bib' || only === 'waste'
  const fixed = same ? Math.max(1, ...days.map((d) => Math.max(d.ml, d.waste, d.reco ?? 0))) : undefined
  const evMax = same ? Math.max(1, ...days.flatMap((d) => d.ev.map((e) => Math.max(e.ml, e.w)))) : undefined
  const hasSein = !only && days.some((d) => d.bMin > 0)
  const hasWaste = !only && days.some((d) => d.waste > 0)
  const empty = !sers.some((x) => x.main > 0 || x.side > 0 || x.extra > 0)
  return (
    <div className="chart">
      {!only && (
        <div className="chart-sum">
          <span className="legend">
            {hasWaste && (<><i className="lg-waste" /> non bu </>)}
            <i className="lg-bib" /> bu
            {hasSein && (<><i className="lg-sein" /> sein</>)}
          </span>
        </div>
      )}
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
        <PCols sers={sers} mode={mode} target={!only || only === 'bib'} fixed={fixed} />
      ) : view === 'axe' ? (
        <PHours sers={sers} mode={mode} fixed={evMax} />
      ) : (
        <PFrise sers={sers} mode={mode} fixed={fixed} />
      )}
    </div>
  )
}

/** Colonnes : une colonne par jour ; dans le graphe combiné, barre mauve du sein à droite (échelle de droite). */
function PCols({ sers, mode, target, fixed }: { sers: Ser[]; mode: Mode; target: boolean; fixed?: number }) {
  const H = 190, top = 14, base = H - 24
  const hasSide = mode.side && sers.some((x) => x.side > 0)
  const PRR = hasSide ? 34 : 6
  const PLL = mode.min ? 40 : PL
  const { ref, tip, show, hide, toVb } = useTip()
  const [hot, setHot] = useState<number | null>(null)
  const max = niceMax((fixed ?? Math.max(...sers.map((x) => Math.max(x.main + x.extra, target ? x.d.reco ?? 0 : 0)), 0)) * 1.05)
  const smax = niceMax(Math.max(...sers.map((x) => x.side), 0) * 1.05)
  const n = Math.max(sers.length, 1)
  const slot = (W - PLL - PRR) / n
  const bw = Math.max(1.5, Math.min(22, slot * (hasSide ? 0.55 : 0.8)))
  const sw = Math.max(1, Math.min(10, slot * 0.28))
  const y = (v: number) => base - (v / max) * (base - top)
  const ys = (v: number) => base - (v / smax) * (base - top)
  const cx = (i: number) => PLL + slot * (i + 0.5) - (hasSide ? sw / 2 + 0.5 : 0)
  const every = Math.ceil(n / 8)
  let tgt = ''
  if (target)
    sers.forEach((x, i) => {
      if (x.d.reco == null) return
      tgt += `${sers[i - 1]?.d.reco == null ? 'M' : 'L'}${PLL + slot * i} ${y(x.d.reco)}H${PLL + slot * (i + 1)}`
    })
  const onMove = (e: React.PointerEvent) => {
    const i = Math.min(n - 1, Math.max(0, Math.floor((toVb(e.clientX) - PLL) / slot)))
    setHot(i)
    show(PLL + slot * (i + 0.5), Math.min(y(sers[i].main + sers[i].extra), hasSide ? ys(sers[i].side) : base), sers[i].tip)
  }
  return (
    <div className="chart-box" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img">
        {ticksFor(max).map((t, k) => (
          <g key={t}>
            <line className="gridl" x1={PLL} x2={W - PRR} y1={y(t)} y2={y(t)} />
            <text className={`axis${mode.min ? ' sein-t' : ''}`} x={PLL - 6} y={y(t) + 3.5} textAnchor="end">{mode.min ? fmtMin(t) : t >= 1000 ? fmtMl(t) : Math.round(t)}</text>
            {hasSide && <text className="axis sein-t" x={W - PRR + 4} y={y(t) + 3.5}>{fmtMin(ticksFor(smax)[k])}</text>}
          </g>
        ))}
        {sers.map((x, i) => {
          const dim = x.d.today ? ' dim' : ''
          return (
            <g key={x.d.key} opacity={hot != null && hot !== i ? 0.5 : undefined}>
              {x.extra > 0 && <rect className={`bar waste${dim}`} x={cx(i) - bw / 2} y={y(x.main + x.extra)} width={bw} height={y(x.main) - y(x.main + x.extra) + 2} rx={2} />}
              {x.main > 0 && <rect className={`bar${mode.tone}${dim}`} x={cx(i) - bw / 2} y={y(x.main)} width={bw} height={base - y(x.main)} rx={2} />}
              {hasSide && x.side > 0 && <rect className={`bar breast${dim}`} x={cx(i) + bw / 2 + 1} y={ys(x.side)} width={sw} height={base - ys(x.side)} rx={2} />}
            </g>
          )
        })}
        {tgt && <path className="target" d={tgt} fill="none" />}
        {sers.map((x, i) => (i % every === 0 ? <text key={x.d.key} className="axis" x={PLL + slot * (i + 0.5)} y={H - 8} textAnchor="middle">{x.d.label}</text> : null))}
        <rect x={PLL} y={0} width={W - PLL - PRR} height={base} fill="transparent" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => { hide(); setHot(null) }} />
      </svg>
      {tip && <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
    </div>
  )
}

const upToToday = <T extends { d: PDay }>(xs: T[]) => {
  const i = xs.findIndex((x) => x.d.today)
  return i < 0 ? xs : xs.slice(0, i + 1)
}

/** Frise : une ligne par jour (le plus récent en haut), valeurs à droite. */
function PFrise({ sers, mode, fixed }: { sers: Ser[]; mode: Mode; fixed?: number }) {
  const rows = upToToday(sers).reverse()
  const hasSide = mode.side && sers.some((x) => x.side > 0)
  const RH = hasSide ? 26 : 20, PLL = 46, PRR = 92, top = 4
  const H = top + rows.length * RH + 4
  const { ref, tip, show, hide } = useTip()
  const max = fixed ?? Math.max(...sers.map((x) => x.main + x.extra), 1)
  const smax = Math.max(...sers.map((x) => x.side), 1)
  const len = W - PLL - PRR
  return (
    <div className="chart-box" ref={ref} onPointerLeave={hide}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img">
        {rows.map((x, i) => {
          const y0 = top + i * RH
          const wm = (x.main / max) * len, we = (x.extra / max) * len, wsd = (x.side / smax) * len
          const tipAt = () => show(PLL + len / 2, y0 + 2, x.tip)
          return (
            <g key={x.d.key} opacity={x.d.today ? 0.75 : undefined} onPointerDown={tipAt} onPointerMove={tipAt}>
              <rect x={0} y={y0} width={W} height={RH} fill="transparent" />
              <text className="axis" x={PLL - 6} y={y0 + 13} textAnchor="end">{x.d.label}</text>
              {x.main > 0 && <rect className={`bar${mode.tone}`} x={PLL} y={y0 + 3} width={Math.max(2, wm)} height={11} rx={3} />}
              {x.extra > 0 && <rect className="bar waste" x={PLL + wm - 2} y={y0 + 3} width={we + 2} height={11} rx={3} />}
              {hasSide && x.side > 0 && <rect className="bar breast" x={PLL} y={y0 + 16} width={Math.max(2, wsd)} height={5} rx={2} />}
              <text className={`fr-v num${mode.tone === ' breast' ? ' sein-t' : mode.tone === ' waste' ? ' waste-t' : ''}`} x={W - PRR + 6} y={y0 + 12}>{x.main ? mode.val(Math.round(x.main)) : '—'}</text>
              {hasSide && x.side > 0 && <text className="fr-v sein-t num" x={W - PRR + 6} y={y0 + 22}>{fmtMin(x.side)}</text>}
            </g>
          )
        })}
      </svg>
      {tip && <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
    </div>
  )
}

/** Heures : une ligne par jour sur 0-24 h, un point par biberon (taille selon la quantité), un trait mauve par tétée. */
function PHours({ sers, mode, fixed }: { sers: Ser[]; mode: Mode; fixed?: number }) {
  const rows = upToToday(sers).reverse()
  const RH = rows.length > 14 ? 16 : 24, PLL = 46, PRR = 8, top = 16
  const H = top + rows.length * RH + 4
  const { ref, tip, show, hide } = useTip()
  const len = W - PLL - PRR
  const x = (h: number) => PLL + (h / 24) * len
  const maxMl = fixed ?? Math.max(...sers.flatMap((s) => s.d.ev.map(mode.dot)), 1)
  return (
    <div className="chart-box" ref={ref} onPointerLeave={hide}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img">
        {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => (
          <g key={h}>
            <line className="gridl" x1={x(h)} x2={x(h)} y1={top - 2} y2={H - 2} />
            <text className="axis" x={x(h)} y={10} textAnchor="middle">{h}h</text>
          </g>
        ))}
        {rows.map((s, i) => {
          const yc = top + i * RH + RH / 2
          const tipAt = () => show(PLL + len / 2, yc - RH / 2, s.tip)
          return (
            <g key={s.d.key} onPointerDown={tipAt} onPointerMove={tipAt}>
              <rect x={0} y={yc - RH / 2} width={W} height={RH} fill="transparent" />
              <text className="axis" x={PLL - 6} y={yc + 3.5} textAnchor="end">{s.d.label}</text>
              {mode.seg &&
                s.d.ev.map((e, k) =>
                  e.bMin > 0 ? <rect key={`b${k}`} className="bar breast" x={x(e.h)} y={yc - (mode.min ? 3 : 2)} width={Math.max(2, x(Math.min(24, e.h + e.bMin / 60)) - x(e.h))} height={mode.min ? 6 : 4} rx={2} /> : null,
                )}
              {s.d.ev.map((e, k) => {
                const v = mode.dot(e)
                return v > 0 ? <circle key={`m${k}`} className={`dot${mode.tone}`} cx={x(e.h)} cy={yc} r={1.8 + 3.4 * Math.sqrt(v / maxMl)} /> : null
              })}
            </g>
          )
        })}
      </svg>
      {tip && <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
    </div>
  )
}
