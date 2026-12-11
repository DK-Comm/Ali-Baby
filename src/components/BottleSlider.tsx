import { useRef } from 'react'

const TOP = 62
const BOTTOM = 242
const MAX = 300
const PX = (BOTTOM - TOP) / MAX
const BODY =
  'M30 62h72a14 14 0 0 1 14 14v150a16 16 0 0 1-16 16H32a16 16 0 0 1-16-16V76a14 14 0 0 1 14-14z'

const snap = (v: number) => Math.min(MAX, Math.max(0, Math.round(v / 5) * 5))
const yOf = (ml: number) => BOTTOM - ml * PX

interface Props {
  /** Quantité préparée au départ (curseur du haut). */
  prepared: number
  onPrepared: (ml: number) => void
  /** Niveau restant dans le biberon après la prise (second curseur). Absent = un seul curseur. */
  rest?: number
  onRest?: (ml: number) => void
  size?: 'md' | 'lg' | 'dock'
}

/**
 * Biberon gradué de 0 à 300 ml, pas de 5 ml.
 * Un curseur règle la quantité préparée ; un second, dans le même biberon, le niveau restant.
 * Bu = préparé − reste.
 */
export function BottleSlider({ prepared, onPrepared, rest, onRest, size = 'md' }: Props) {
  const dual = rest != null && !!onRest
  // Glissement relatif (1 px = 1 ml, cran de 5 ml) : pas besoin de viser, le pouce glisse où il veut.
  // Avec deux curseurs : moitié gauche = préparé (rond bleu), moitié droite = reste (rond foncé).
  const drag = useRef<{ which: 'prepared' | 'rest'; y: number; from: number } | null>(null)
  const down = (e: React.PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    const r = e.currentTarget.getBoundingClientRect()
    const which = dual && e.clientX - r.left > r.width / 2 ? 'rest' : 'prepared'
    drag.current = { which, y: e.clientY, from: which === 'rest' ? rest! : prepared }
  }
  const moveTo = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current
    if (!d || e.buttons === 0) return
    const ml = snap(d.from + (d.y - e.clientY))
    if (d.which === 'rest') onRest!(Math.min(prepared, ml))
    else onPrepared(ml)
  }
  const yP = yOf(prepared)
  const yR = yOf(dual ? rest! : prepared)
  return (
    <svg
      className={`bottle bottle-${size}`}
      viewBox="0 0 132 250"
      role="group"
      aria-label={dual ? `Biberon : ${prepared} ml préparés, ${rest} ml restants` : `Biberon : ${prepared} ml préparés`}
      data-prepared={prepared}
      data-rest={dual ? rest : undefined}
      onPointerDown={down}
      onPointerMove={moveTo}
      onPointerUp={() => (drag.current = null)}
    >
      <defs>
        <clipPath id="bottle-body"><path d={BODY} /></clipPath>
        <pattern id="bottle-drunk" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="7" stroke="var(--accent)" strokeWidth="2" opacity="0.35" />
        </pattern>
      </defs>
      <path d="M54 6c0-4 24-4 24 0l4 20H50z" fill="var(--surface-2)" stroke="var(--line)" strokeWidth="2" />
      <rect x="34" y="26" width="64" height="28" rx="8" fill="var(--accent)" />
      <g clipPath="url(#bottle-body)">
        <rect x="0" y={TOP} width="132" height="190" fill="var(--surface-2)" />
        {/* lait restant */}
        <rect x="0" y={yR} width="132" height={BOTTOM - yR + 10} fill="var(--milk)" />
        {/* partie bue : entre le niveau restant et le niveau préparé */}
        {dual && yR > yP && <rect x="0" y={yP} width="132" height={yR - yP} fill="url(#bottle-drunk)" />}
        {prepared > 0 && <rect x="0" y={yP - 2} width="132" height="4" fill="var(--accent)" />}
        {dual && rest! < prepared && <rect x="0" y={yR - 1.5} width="132" height="3" fill="var(--text)" />}
      </g>
      <path d={BODY} fill="none" stroke="var(--line)" strokeWidth="2" />
      {[50, 100, 150, 200, 250].map((ml) => (
        <g key={ml}>
          <path d={`M102 ${yOf(ml)}h12`} stroke="var(--text-2)" strokeWidth="1.5" opacity="0.6" />
          <text x="98" y={yOf(ml) + 3} fontSize="9" textAnchor="end" fill="var(--text-2)">{ml}</text>
        </g>
      ))}
      {/* poignées */}
      <circle cx="16" cy={yP} r="9" fill="var(--accent)" stroke="var(--surface)" strokeWidth="2.5" />
      {dual && <circle cx="116" cy={yR} r="9" fill="var(--text)" stroke="var(--surface)" strokeWidth="2.5" />}
    </svg>
  )
}
