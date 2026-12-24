import { useRef } from 'react'

// Biberon étroit et haut : plus de course sous le pouce.
const W = 112
const H = 300
const TOP = 66
const BOTTOM = 290
const MAX = 300
const PX = (BOTTOM - TOP) / MAX
const L = 10
const R = W - 10
const CX = W / 2
const BODY = `M${L + 13} ${TOP}h${R - L - 26}a13 13 0 0 1 13 13v${BOTTOM - TOP - 29}a16 16 0 0 1-16 16H${L + 16}a16 16 0 0 1-16-16V${TOP + 13}a13 13 0 0 1 13-13z`

const snap = (v: number) => Math.min(MAX, Math.max(0, Math.round(v / 5) * 5))
const yOf = (ml: number) => BOTTOM - ml * PX

export type Knob = 'prepared' | 'rest'

interface Props {
  /** Quantité préparée au départ (boule bleue « P »). */
  prepared: number
  onPrepared: (ml: number) => void
  /** Niveau restant dans le biberon après la prise (boule foncée « R »). Absent = une seule boule. */
  rest?: number
  onRest?: (ml: number) => void
  /** Boule en cours de glissement (null au relâchement), pour mettre la valeur en évidence. */
  onActive?: (k: Knob | null) => void
  size?: 'md' | 'lg' | 'dock'
  /** Appui court sans glisser : lance le biberon. */
  onTap?: () => void
}

/**
 * Biberon gradué de 0 à 300 ml, pas de 5 ml. Deux boules au centre : P (préparé) et R (reste).
 * Le doigt prend la boule la plus proche, puis glisse en relatif (1 px ≈ 1 ml).
 * Tant que le préparé est à 0, la boule R est verrouillée. Bu = préparé − reste.
 */
export function BottleSlider({ prepared, onPrepared, rest, onRest, onActive, size = 'md', onTap }: Props) {
  const dual = rest != null && !!onRest
  const restOn = dual && prepared > 0
  const drag = useRef<{ which: Knob; y: number; from: number } | null>(null)
  const press = useRef<{ x: number; y: number; t: number; moved: boolean } | null>(null)
  const down = (e: React.PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    const r = e.currentTarget.getBoundingClientRect()
    const vy = ((e.clientY - r.top) / r.height) * H // position du doigt dans le dessin
    const which: Knob = restOn && Math.abs(vy - yOf(rest!)) < Math.abs(vy - yOf(prepared)) ? 'rest' : 'prepared'
    drag.current = { which, y: e.clientY, from: which === 'rest' ? rest! : prepared }
    press.current = { x: e.clientX, y: e.clientY, t: Date.now(), moved: false }
    onActive?.(which)
  }
  const moveTo = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current
    if (!d || e.buttons === 0) return
    const p = press.current
    if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) p.moved = true
    if (p && !p.moved) return
    const r = e.currentTarget.getBoundingClientRect()
    const ml = snap(d.from + ((d.y - e.clientY) / r.height) * H / PX)
    if (d.which === 'rest') onRest!(Math.min(prepared, ml))
    else onPrepared(ml)
  }
  const up = (e: React.PointerEvent<SVGSVGElement>) => {
    const p = press.current
    press.current = null
    drag.current = null
    onActive?.(null)
    if (onTap && p && e.type === 'pointerup' && !p.moved && Date.now() - p.t < 500) onTap()
  }
  const yP = yOf(prepared)
  const yR = yOf(dual ? (restOn ? rest! : 0) : prepared)
  const knob = (y: number, fill: string, txt: string, txtFill: string) => (
    <g>
      <circle cx={CX} cy={y} r="13" fill={fill} stroke="var(--surface)" strokeWidth="3" />
      <text x={CX} y={y + 4.2} fontSize="11" fontWeight="800" textAnchor="middle" fill={txtFill}>{txt}</text>
    </g>
  )
  return (
    <svg
      className={`bottle bottle-${size}`}
      viewBox={`0 0 ${W} ${H}`}
      role="group"
      aria-label={dual ? `Biberon : ${prepared} ml préparés, ${rest} ml restants` : `Biberon : ${prepared} ml préparés`}
      data-prepared={prepared}
      data-rest={dual ? rest : undefined}
      {...(onTap && { tabIndex: 0, onKeyDown: (e: React.KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && onTap() })}
      onPointerDown={down}
      onPointerMove={moveTo}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <defs>
        <clipPath id="bottle-body"><path d={BODY} /></clipPath>
        <pattern id="bottle-drunk" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="7" stroke="var(--accent)" strokeWidth="2" opacity="0.35" />
        </pattern>
      </defs>
      <path d={`M${CX - 12} 8c0-4 24-4 24 0l4 20H${CX - 16}z`} fill="var(--surface-2)" stroke="var(--line)" strokeWidth="2" />
      <rect x={CX - 30} y="30" width="60" height="28" rx="8" fill="var(--accent)" />
      <g clipPath="url(#bottle-body)">
        <rect x="0" y={TOP} width={W} height={BOTTOM - TOP + 10} fill="var(--surface-2)" />
        <rect x="0" y={yR} width={W} height={BOTTOM - yR + 10} fill="var(--milk)" />
        {restOn && yR > yP && <rect x="0" y={yP} width={W} height={yR - yP} fill="url(#bottle-drunk)" />}
        {prepared > 0 && <rect x="0" y={yP - 2} width={W} height="4" fill="var(--accent)" />}
        {restOn && rest! < prepared && <rect x="0" y={yR - 1.5} width={W} height="3" fill="var(--text)" />}
      </g>
      <path d={BODY} fill="none" stroke="var(--line)" strokeWidth="2" />
      {[50, 100, 150, 200, 250].map((ml) => (
        <g key={ml}>
          <path d={`M${R - 13} ${yOf(ml)}h10`} stroke="var(--text-2)" strokeWidth="1.5" opacity="0.6" />
          <text x={R - 16} y={yOf(ml) + 3} fontSize="9" textAnchor="end" fill="var(--text-2)">{ml}</text>
        </g>
      ))}
      {restOn && knob(yR, 'var(--text)', 'R', 'var(--surface)')}
      {knob(yP, 'var(--accent)', dual ? 'P' : '', '#fff')}
    </svg>
  )
}
