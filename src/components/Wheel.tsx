import { useEffect, useRef } from 'react'

const ITEM = 44

/** Molette verticale façon réglage d'alarme : fait défiler pour choisir une valeur. */
export function Wheel({ value, max, unit, onChange }: { value: number; max: number; unit: string; onChange: (v: number) => void }) {
  const ref = useRef<HTMLUListElement>(null)
  useEffect(() => {
    const el = ref.current
    if (el && Math.round(el.scrollTop / ITEM) !== value) el.scrollTop = value * ITEM
  }, [value])
  return (
    <div className="wheel">
      <span className="unit">{unit}</span>
      <ul
        ref={ref}
        onScroll={(e) => {
          const v = Math.min(max, Math.max(0, Math.round(e.currentTarget.scrollTop / ITEM)))
          if (v !== value) onChange(v)
        }}
      >
        {Array.from({ length: max + 1 }, (_, i) => (
          <li key={i} className={i === value ? 'on' : ''} onClick={() => ref.current?.scrollTo({ top: i * ITEM, behavior: 'smooth' })}>
            {i}
          </li>
        ))}
      </ul>
    </div>
  )
}
