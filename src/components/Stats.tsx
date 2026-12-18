import { useState } from 'react'
import { addDays, dayKey, dayStart, dayTotals, Feed, fmtDuration, hhmm, isOpen, predictNext, recommendedMl, rowsForDay, wasteByDay, wasteMl } from '../model'
import { State, setChartView, setStatsOrder } from '../store'
import { SortableCards } from './SortableCards'
import { BarChart, BarItem, DayChart } from './Charts'

type Range = 'jour' | 'semaine' | 'mois' | 'tout'
const RANGES: { id: Range; label: string }[] = [
  { id: 'jour', label: 'Jour' },
  { id: 'semaine', label: 'Semaine' },
  { id: 'mois', label: 'Mois' },
  { id: 'tout', label: 'Tout' },
]
const SLOTS = ['0-3h', '3-6', '6-9', '9-12', '12-15', '15-18', '18-21', '21-24']

export function Stats({ s, sorted, now }: { s: State; sorted: Feed[]; now: Date }) {
  const [range, setRange] = useState<Range>('semaine')
  const today = dayKey(now)
  const [day, setDay] = useState(today)
  const first = sorted.length ? dayKey(sorted[0].ts) : today
  const span = range === 'semaine' ? 7 : range === 'mois' ? 30 : 0
  let from = range === 'jour' ? day : range === 'tout' ? first : addDays(today, -(span - 1))
  const to = range === 'jour' ? day : today
  if (range === 'tout' && from > today) from = today

  const keys: string[] = []
  for (let k = from; k <= to; k = addDays(k, 1)) keys.push(k)
  const inRange = sorted.filter((f) => {
    const k = dayKey(f.ts)
    return k >= from && k <= to
  })
  const totals = dayTotals(sorted)
  const items: BarItem[] = keys.map((k) => {
    const t = totals.get(k)
    const d = dayStart(k)
    const reco = recommendedMl(s.settings, d)
    const long = d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })
    return {
      key: k,
      label: keys.length <= 7 ? d.toLocaleDateString('fr-FR', { weekday: 'short' }) : `${d.getDate()}/${d.getMonth() + 1}`,
      value: t?.ml ?? 0,
      target: reco,
      dim: k === today,
      tip: `${long} · ${t?.ml ?? 0} ml${reco ? ` / ${reco}` : ''} · ${t?.count ?? 0} bib.`,
    }
  })

  // Indicateurs : moyennes sur les jours complets (hors aujourd'hui) quand il y en a.
  const full = keys.filter((k) => k !== today && totals.has(k))
  const base = full.length ? full : keys.filter((k) => totals.has(k))
  const avgMl = base.length ? Math.round(base.reduce((a, k) => a + totals.get(k)!.ml, 0) / base.length) : 0
  const avgCount = base.length ? base.reduce((a, k) => a + totals.get(k)!.count, 0) / base.length : 0
  const laps: number[] = []
  sorted.forEach((f, i) => {
    const k = dayKey(f.ts)
    if (i > 0 && k >= from && k <= to) laps.push((new Date(f.ts).getTime() - new Date(sorted[i - 1].ts).getTime()) / 60000)
  })
  const avgLaps = laps.length ? laps.reduce((a, b) => a + b, 0) / laps.length : null
  const waste = wasteMl(inRange)
  const wasteAll = wasteMl(sorted).wasted

  // Lait non bu : par jour sur la période, ou par session quand on regarde une seule journée.
  const wasteDay = wasteByDay(sorted)
  const wasteItems: BarItem[] =
    range === 'jour'
      ? rowsForDay(sorted, day, s.settings.intervalMin)
          .filter((r) => r.preparedMl && !isOpen(r))
          .map((r) => ({ key: r.id, label: hhmm(r.ts), value: (r.preparedMl ?? 0) - r.bottleMl, tip: `${hhmm(r.ts)} · ${(r.preparedMl ?? 0) - r.bottleMl} ml non bus sur ${r.preparedMl} préparés` }))
      : items.map((it) => ({ key: it.key, label: it.label, value: wasteDay.get(it.key) ?? 0, dim: it.dim, tip: `${it.tip.split(' · ')[0]} · ${wasteDay.get(it.key) ?? 0} ml non bus` }))

  // Profil horaire : ml moyens par biberon selon la tranche de 3 h.
  const buckets = SLOTS.map(() => ({ sum: 0, n: 0 }))
  for (const f of inRange) {
    if (!f.bottleMl) continue
    const b = buckets[Math.floor(new Date(f.ts).getHours() / 3)]
    b.sum += f.bottleMl
    b.n += 1
  }
  const profile: BarItem[] = buckets.map((b, i) => {
    const avg = b.n ? b.sum / b.n : 0
    return { key: SLOTS[i], label: SLOTS[i], value: Math.round(avg), tip: `${SLOTS[i]} · ${Math.round(avg)} ml en moyenne · ${b.n} bib.` }
  })
  const filled = profile.filter((_, i) => buckets[i].n >= 2)
  const hi = filled.length >= 2 ? filled.reduce((a, b) => (b.value > a.value ? b : a)) : null
  const lo = filled.length >= 2 ? filled.reduce((a, b) => (b.value < a.value ? b : a)) : null
  const pred = predictNext(sorted, s.settings, now)
  const name = s.settings.babyName || 'Bébé'

  return (
    <div className="page">
      <div className="topbar"><h1>Statistiques</h1></div>
      <div className="seg" role="tablist">
        {RANGES.map((r) => (
          <button key={r.id} role="tab" aria-selected={range === r.id} className={range === r.id ? 'on' : ''} onClick={() => setRange(r.id)}>{r.label}</button>
        ))}
      </div>

      <SortableCards
        order={s.statsOrder}
        onOrder={setStatsOrder}
        cards={[
          {
            id: 'main',
            node: range === 'jour' ? (
              <>
          <div className="row between" style={{ marginBottom: 6 }}>
            <button className="btn" aria-label="Jour précédent" onClick={() => setDay(addDays(day, -1))}>‹</button>
            <b>{dayStart(day).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</b>
            <button className="btn" aria-label="Jour suivant" disabled={day >= today} onClick={() => setDay(addDays(day, 1))}>›</button>
          </div>
          <DayChart rows={rowsForDay(sorted, day, s.settings.intervalMin)} target={recommendedMl(s.settings, dayStart(day))} nowH={day === today ? now.getHours() + now.getMinutes() / 60 : null} view={s.chartView} onView={setChartView} />
          <div className="legend"><span><i />cumul bu</span><span><i className="dash" />dose recommandée</span></div>
              </>
            ) : (
              <>
          <h2>Consommation par jour</h2>
          <BarChart items={items} />
          <div className="legend"><span><i />ml bus</span><span><i className="dash" />dose recommandée</span></div>
              </>
            ),
          },
          {
            id: 'avg',
            half: true,
            node: (
              <>
          <h2>{range === 'jour' ? 'Total' : 'Moyenne / jour'}</h2>
          <div className="big num">{range === 'jour' ? totals.get(day)?.ml ?? 0 : avgMl} <small>ml</small></div>
          <div className="muted">
            {range === 'jour' ? `${totals.get(day)?.count ?? 0} biberons` : `${avgCount.toFixed(1).replace('.', ',')} biberons`}
            {avgLaps != null ? ` · laps ${fmtDuration(avgLaps)}` : ''}
          </div>
              </>
            ),
          },
          {
            id: 'waste',
            half: true,
            node: (
              <>
          <h2>Lait non bu</h2>
          <div className="big num">{waste.wasted} <small>ml</small></div>
          <div className="muted">
            {waste.tracked ? `${Math.round((waste.wasted / waste.prepared) * 100)} % du préparé sur la période` : 'Aucun biberon terminé sur la période'}
            <br />Cumul depuis le début : <b style={{ color: 'var(--text)' }}>{wasteAll} ml</b>
          </div>
              </>
            ),
          },
          {
            id: 'wasteChart',
            node: (
              <>
        <h2>Lait non bu {range === 'jour' ? 'par session' : 'par jour'}</h2>
        <BarChart items={wasteItems} height={130} />
        <div className="muted" style={{ marginTop: 6 }}>
          {waste.wasted} ml sur la période · {wasteAll} ml depuis le début
        </div>
              </>
            ),
          },
          ...(range !== 'jour'
            ? [
                {
                  id: 'profile',
                  node: (
                    <>
          <h2>Profil horaire · ml moyens par biberon</h2>
          <BarChart items={profile} height={130} />
          {hi && lo && hi.key !== lo.key && (
            <div className="note" style={{ marginTop: 10 }}>
              {name} boit le plus sur la tranche {hi.label} ({hi.value} ml en moyenne) et le moins sur {lo.label} ({lo.value} ml).
            </div>
          )}
                    </>
                  ),
                },
              ]
            : []),
          {
            id: 'pred',
            node: (
              <>
        <h2>Prévision du prochain biberon</h2>
        {pred.basis === 'aucune' ? (
          <div className="muted">Pas assez de données : la prévision démarre après 5 biberons, ou dès que la date de naissance est renseignée.</div>
        ) : (
          <>
            <div className="big num">{pred.prepareMl} <small>ml à préparer</small></div>
            <div className="muted" style={{ marginTop: 6 }}>
              {pred.basis === 'historique'
                ? `Bu attendu : environ ${pred.expectedMl} ml. Calculé sur ${pred.samples} biberons des 10 derniers jours, en donnant plus de poids aux jours récents et à la même heure de la journée.`
                : 'Estimation provisoire : dose quotidienne ÷ nombre de biberons par jour. Elle s’affinera avec l’historique (5 biberons minimum).'}
            </div>
          </>
        )}
              </>
            ),
          },
        ]}
      />
    </div>
  )
}
