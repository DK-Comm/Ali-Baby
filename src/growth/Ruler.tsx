import { useRef } from 'react'
import { Metric, snap } from './model'

const W = 340
const H = 64
const PX = 7 // pixels par cran

/** Réglette horizontale : on fait glisser n'importe où, un cran tous les 7 px. Le repère central donne la valeur. */
/** `axis` = 'y' quand la réglette est affichée tournée d'un quart de tour (carnet en paysage forcé). */
export function Ruler({ metric, value, onChange, axis = 'x' }: { metric: Metric; value: number; onChange: (v: number) => void; axis?: 'x' | 'y' }) {
  const drag = useRef<{ x: number; from: number } | null>(null)
  const ticks = []
  const n = Math.ceil(W / 2 / PX) + 1
  for (let i = -n; i <= n; i++) {
    const v = Math.round((value + i * metric.step) * 100) / 100
    if (v < metric.min || v > metric.max) continue
    const major = Math.abs(v / metric.major - Math.round(v / metric.major)) < 1e-6
    const x = W / 2 + i * PX
    ticks.push(
      <g key={i}>
        <line x1={x} x2={x} y1={major ? 22 : 34} y2={50} stroke="var(--text-2)" strokeWidth={major ? 1.6 : 1} opacity={major ? 0.9 : 0.45} />
        {major && (
          <text x={x} y={15} fontSize="10.5" textAnchor="middle" fill="var(--text-2)">
            {metric.key === 'weightG' ? (v / 1000).toFixed(1).replace('.', ',') : v}
          </text>
        )}
      </g>,
    )
  }
  return (
    <svg
      className="ruler"
      viewBox={`0 0 ${W} ${H}`}
      role="slider"
      tabIndex={0}
      aria-label={metric.label}
      aria-valuemin={metric.min}
      aria-valuemax={metric.max}
      aria-valuenow={value}
      aria-valuetext={metric.fmt(value)}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { x: axis === 'x' ? e.clientX : e.clientY, from: value }
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d || e.buttons === 0) return
        // Glisser vers la gauche fait défiler la réglette vers les valeurs supérieures, comme un mètre ruban.
        const pos = axis === 'x' ? e.clientX : e.clientY
        onChange(snap(metric, d.from + Math.round((d.x - pos) / PX) * metric.step))
      }}
      onPointerUp={() => (drag.current = null)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') onChange(snap(metric, value + metric.step))
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') onChange(snap(metric, value - metric.step))
      }}
    >
      <rect x="0" y="0" width={W} height={H} rx="14" fill="var(--surface-2)" />
      {ticks}
      <path d={`M${W / 2} 18V56`} stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" />
      <path d={`M${W / 2 - 6} 58h12l-6 -7z`} fill="var(--accent)" />
    </svg>
  )
}
