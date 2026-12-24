/** Curseur gauche-droite (crans de 5 ml) avec − / + pour l'ajustement fin. */
export function HSlider({
  label,
  value,
  max,
  onChange,
  tone = 'blue',
  disabled,
  hint,
}: {
  label: string
  value: number
  max: number
  onChange: (v: number) => void
  tone?: 'blue' | 'red'
  disabled?: boolean
  hint?: string
}) {
  const step = 5
  const m = Math.max(step, max)
  const v = Math.min(m, Math.max(0, value))
  const set = (x: number) => onChange(Math.min(m, Math.max(0, Math.round(x / step) * step)))
  const pct = (v / m) * 100
  return (
    <div className={`hs ${tone}${disabled ? ' off' : ''}`}>
      <div className="hs-top">
        <span className="hs-lbl">{label}</span>
        <span className="hs-val">
          <button type="button" aria-label={`${label} moins 5 ml`} disabled={disabled || v <= 0} onClick={() => set(v - step)}>−</button>
          <b className="num">{disabled ? '—' : `${v} ml`}</b>
          <button type="button" aria-label={`${label} plus 5 ml`} disabled={disabled || v >= m} onClick={() => set(v + step)}>+</button>
        </span>
      </div>
      <input
        type="range"
        min={0}
        max={m}
        step={step}
        value={v}
        disabled={disabled}
        aria-label={label}
        style={{ ['--p' as string]: `${pct}%` }}
        onChange={(e) => set(+e.target.value)}
      />
      {hint && <div className="hs-hint">{hint}</div>}
    </div>
  )
}
