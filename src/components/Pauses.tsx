import { bottlesOf, breastEndOf, dayKey, Feed, fmtDuration, hhmm } from '../model'

/** Durée supposée d'un biberon dont la fin n'a pas été notée (avant l'enregistrement de l'heure de fin). */
const BOTTLE_EST_MIN = 20
/** Au-delà, l'écart vient d'un repas non noté (feuilles papier incomplètes), pas d'un sommeil. */
const MAX_PAUSE_MIN = 8 * 60
type Meal = { start: number; end: number; est: boolean }
type Pause = { from: number; to: number; min: number; night: boolean; est: boolean }

/** Repas (début → fin), fusionnés quand ils se chevauchent (biberon + sein dans la même session). */
export const mealsOf = (sorted: Feed[]): Meal[] => {
  const out: Meal[] = []
  for (const f of sorted) {
    const bib = bottlesOf(f).some((b) => b.preparedMl > 0)
    const sein = f.breastMin > 0 || !!f.breastL || !!f.breastR
    // Feuilles papier écartées : prises manquantes et tétées sans durée fausseraient les pauses.
    if ((!bib && !sein) || f.breastStart || f.author === 'Papier') continue
    const start = new Date(f.ts).getTime()
    let end = 0
    let est = false
    if (f.endedAt) end = new Date(f.endedAt).getTime()
    if (sein) end = Math.max(end, breastEndOf(f)?.getTime() ?? 0)
    if (bib && !f.endedAt) { end = Math.max(end, start + BOTTLE_EST_MIN * 60000); est = true }
    if (end <= start) end = start + 60000
    const last = out[out.length - 1]
    if (last && start <= last.end) { last.end = Math.max(last.end, end); last.est = last.est || est }
    else out.push({ start, end, est })
  }
  return out
}

/** Pauses entre la fin d'un repas et le début du suivant. Nuit = milieu de la pause entre 20 h et 8 h. */
export const pausesOf = (meals: Meal[]): Pause[] => {
  const out: Pause[] = []
  for (let i = 1; i < meals.length; i++) {
    const from = meals[i - 1].end
    const to = meals[i].start
    if (to - from < 60000 || to - from > MAX_PAUSE_MIN * 60000) continue
    const h = new Date((from + to) / 2).getHours()
    out.push({ from, to, min: Math.round((to - from) / 60000), night: h >= 20 || h < 8, est: meals[i - 1].est })
  }
  return out
}

const at = (t: number) => hhmm(new Date(t).toISOString())
const dayLbl = (k: string) => new Date(`${k}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })

export function PauseCard({ sorted, keys, name }: { sorted: Feed[]; keys: string[]; name: string }) {
  const meals = mealsOf(sorted)
  const all = pausesOf(meals)
  const ks = keys.slice(-21) // frise : 3 semaines au plus
  const inK = new Set(keys)
  const ps = all.filter((p) => inK.has(dayKey(new Date(p.from).toISOString())))
  if (!ps.length) return (<><h2>Pauses · quand elle dort</h2><div className="muted">Pas encore de pause sur la période : il faut au moins deux repas.</div></>)
  const best = ps.reduce((a, b) => (b.min > a.min ? b : a))
  const avg = Math.round(ps.reduce((a, p) => a + p.min, 0) / ps.length)
  const nights = ps.filter((p) => p.night)
  const days = ps.filter((p) => !p.night)
  const maxOf = (l: Pause[]) => (l.length ? Math.max(...l.map((p) => p.min)) : 0)
  // Tendance : plus longue pause de nuit, première moitié vs seconde moitié des jours de la période.
  const perDay = keys.map((k) => maxOf(nights.filter((p) => dayKey(new Date(p.from).toISOString()) === k))).filter((v) => v > 0)
  const half = Math.floor(perDay.length / 2)
  const trend = half >= 2 ? Math.round(perDay.slice(-half).reduce((a, b) => a + b, 0) / half - perDay.slice(0, half).reduce((a, b) => a + b, 0) / half) : null
  const anyEst = ps.some((p) => p.est)
  // Frise : une ligne par jour, de 0 h à 24 h.
  const W = 320, X0 = 44, RH = 13, GAP = 4
  const H = ks.length * (RH + GAP) + 16
  const x = (t: number, k: string) => X0 + ((t - new Date(`${k}T00:00:00`).getTime()) / 86400000) * (W - X0)
  return (
    <>
      <h2>Pauses · quand elle dort</h2>
      <div className="pz-big">
        <div><small>Plus longue pause</small><b className="num">{fmtDuration(best.min)}</b><span className="muted">{at(best.from)} → {at(best.to)} · {dayLbl(dayKey(new Date(best.from).toISOString()))}</span></div>
      </div>
      <div className="pz-grid">
        <div><small>Pause moyenne</small><b className="num">{fmtDuration(avg)}</b></div>
        <div><small>Plus longue · nuit</small><b className="num">{nights.length ? fmtDuration(maxOf(nights)) : '—'}</b></div>
        <div><small>Plus longue · jour</small><b className="num">{days.length ? fmtDuration(maxOf(days)) : '—'}</b></div>
      </div>
      <svg className="pz-map" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Frise des repas et des pauses, une ligne par jour">
        {[0, 6, 12, 18, 24].map((h) => {
          const xx = X0 + (h / 24) * (W - X0)
          return <g key={h}><line x1={xx} x2={xx} y1={0} y2={H - 14} className="pz-grid-l" /><text x={xx} y={H - 3} textAnchor="middle" className="pz-ax">{h} h</text></g>
        })}
        {ks.map((k, r) => {
          const y = r * (RH + GAP)
          const d0 = new Date(`${k}T00:00:00`).getTime()
          const d1 = d0 + 86400000
          const longest = maxOf(all.filter((p) => p.to > d0 && p.from < d1).map((p) => ({ ...p, min: Math.round((Math.min(p.to, d1) - Math.max(p.from, d0)) / 60000) })))
          return (
            <g key={k}>
              <text x={X0 - 5} y={y + RH - 3} textAnchor="end" className="pz-ax">{dayLbl(k)}</text>
              <rect x={X0} y={y} width={W - X0} height={RH} rx={3} className="pz-row" />
              {all.filter((p) => p.to > d0 && p.from < d1).map((p, i) => {
                const a = Math.max(p.from, d0), b = Math.min(p.to, d1)
                const m = Math.round((b - a) / 60000)
                return m >= 90 ? <rect key={i} x={x(a, k)} y={y} width={Math.max(1, x(b, k) - x(a, k))} height={RH} rx={3} className={`pz-p${m === longest ? ' top' : ''}`}><title>{`Pause ${fmtDuration(p.min)} · ${at(p.from)} → ${at(p.to)}`}</title></rect> : null
              })}
              {meals.filter((m) => m.end > d0 && m.start < d1).map((m, i) => (
                <rect key={`m${i}`} x={x(Math.max(m.start, d0), k)} y={y + 2} width={Math.max(2, x(Math.min(m.end, d1), k) - x(Math.max(m.start, d0), k))} height={RH - 4} rx={1.5} className="pz-m" />
              ))}
            </g>
          )
        })}
      </svg>
      <div className="pz-legend"><i className="m" /> repas <i className="p" /> pause d’1ʰ30 et plus <i className="t" /> plus longue du jour</div>
      {trend != null && Math.abs(trend) >= 10 && (
        <div className="note" style={{ marginTop: 8 }}>
          {trend > 0 ? `Les nuits de ${name} s’allongent : la plus longue pause de nuit gagne ${fmtDuration(trend)} en moyenne sur la période.` : `La plus longue pause de nuit raccourcit de ${fmtDuration(-trend)} en moyenne sur la période (pic de croissance ?).`}
        </div>
      )}
      <div className="muted pz-foot">
        Pause = de la fin d’un repas (biberon terminé ou tétée arrêtée) au début du suivant. Nuit : 20 h – 8 h.
        {anyEst && ` Biberons sans heure de fin notée : fin estimée à ${BOTTLE_EST_MIN} min.`} Saisies de l’appli uniquement (pas les feuilles papier) ; écarts de plus de 8 h ignorés.
      </div>
    </>
  )
}
