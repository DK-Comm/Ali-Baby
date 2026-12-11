const TOP = 62
const BOTTOM = 242
const MAX = 300
const PX = (BOTTOM - TOP) / MAX
const BODY =
  'M30 62h72a14 14 0 0 1 14 14v150a16 16 0 0 1-16 16H32a16 16 0 0 1-16-16V76a14 14 0 0 1 14-14z'

const clamp = (v: number) => Math.min(MAX, Math.max(0, Math.round(v / 5) * 5))

/** Curseur vertical dans un biberon : 0 à 300 ml, pas de 5 ml. */
export function BottleSlider({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const fromPointer = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const yVb = ((e.clientY - r.top) / r.height) * 250
    onChange(clamp((BOTTOM - yVb) / PX))
  }
  const level = BOTTOM - value * PX
  return (
    <svg
      className="bottle"
      viewBox="0 0 132 250"
      role="slider"
      tabIndex={0}
      aria-label="Quantité bue en millilitres"
      aria-valuemin={0}
      aria-valuemax={MAX}
      aria-valuenow={value}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        fromPointer(e)
      }}
      onPointerMove={(e) => e.buttons > 0 && fromPointer(e)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp') onChange(clamp(value + 5))
        if (e.key === 'ArrowDown') onChange(clamp(value - 5))
      }}
    >
      <defs>
        <clipPath id="bottle-body"><path d={BODY} /></clipPath>
      </defs>
      <path d="M54 6c0-4 24-4 24 0l4 20H50z" fill="var(--surface-2)" stroke="var(--line)" strokeWidth="2" />
      <rect x="34" y="26" width="64" height="28" rx="8" fill="var(--accent)" />
      <g clipPath="url(#bottle-body)">
        <rect x="0" y={TOP} width="132" height="190" fill="var(--surface-2)" />
        <rect x="0" y={level} width="132" height={BOTTOM - level + 10} fill="var(--milk)" />
        {value > 0 && <rect x="0" y={level - 2} width="132" height="4" fill="var(--accent)" />}
      </g>
      <path d={BODY} fill="none" stroke="var(--line)" strokeWidth="2" />
      {[50, 100, 150, 200, 250].map((ml) => (
        <g key={ml}>
          <path d={`M100 ${BOTTOM - ml * PX}h14`} stroke="var(--text-2)" strokeWidth="1.5" opacity="0.6" />
          <text x="96" y={BOTTOM - ml * PX + 3} fontSize="9" textAnchor="end" fill="var(--text-2)">{ml}</text>
        </g>
      ))}
    </svg>
  )
}
