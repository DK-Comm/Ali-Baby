import { PauseCard } from './Pauses'
import { StoolCard } from '../diaper/Diapers'
import { useState } from 'react'
import { addDays, bottleGivers, breastSecs, dayKey, dayStart, dayTotals, Feed, fmtDuration, fmtMin, fmtMl, isOpen, mlParts, predictNext, recommendedMl, rowsForDay, wasteByDay, wasteMl } from '../model'
import { ChartView, State, setStatsOrder, setStatsView } from '../store'
import { SortableCards } from './SortableCards'
import { BarChart, BarItem, DayChart, Only, PDay, PeriodChart } from './Charts'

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
  // Navigation : 0 = semaine (lundi → dimanche) ou mois civil en cours, 1 = le précédent, etc.
  const [off, setOff] = useState(0)
  const pick = (r: Range) => { setRange(r); setOff(0) }
  const t0 = dayStart(today)
  const wk0 = addDays(today, -((t0.getDay() + 6) % 7))
  let from = today
  let to = today
  if (range === 'jour') from = to = day
  else if (range === 'semaine') { from = addDays(wk0, -7 * off); to = addDays(from, 6) }
  else if (range === 'mois') {
    const m = new Date(t0.getFullYear(), t0.getMonth() - off, 1)
    from = dayKey(m)
    to = dayKey(new Date(m.getFullYear(), m.getMonth() + 1, 0))
  } else from = first > today ? today : first
  const canPrev = range !== 'tout' && from > first
  const fmtD = (k: string, o: Intl.DateTimeFormatOptions) => dayStart(k).toLocaleDateString('fr-FR', o)
  const navLabel = range === 'semaine'
    ? `${fmtD(from, { day: 'numeric', ...(from.slice(5, 7) !== to.slice(5, 7) && { month: 'short' }) })} – ${fmtD(to, { day: 'numeric', month: 'short' })}`
    : fmtD(from, { month: 'long', year: 'numeric' }).replace(/^./, (c) => c.toUpperCase())
  const navSub = off === 0 ? (range === 'semaine' ? 'cette semaine' : 'ce mois-ci') : off === 1 ? (range === 'semaine' ? 'semaine dernière' : 'mois dernier') : range === 'semaine' ? `il y a ${off} semaines` : `il y a ${off} mois`

  const keys: string[] = []
  for (let k = from; k <= to; k = addDays(k, 1)) keys.push(k)
  const inRange = sorted.filter((f) => {
    const k = dayKey(f.ts)
    return k >= from && k <= to
  })
  const totals = dayTotals(sorted)
  const wasteDay = wasteByDay(sorted)
  const items: BarItem[] = keys.map((k) => {
    const t = totals.get(k)
    const d = dayStart(k)
    const reco = recommendedMl(s.settings, d)
    const long = d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })
    return {
      key: k,
      label: keys.length <= 7 ? d.toLocaleDateString('fr-FR', { weekday: 'short' }) : `${d.getDate()}/${d.getMonth() + 1}`,
      value: t?.ml ?? 0,
      extra: wasteDay.get(k) ?? 0,
      target: reco,
      dim: k === today,
      tip: `${long} · ${(t?.ml ?? 0) + (wasteDay.get(k) ?? 0)} prép. · ${wasteDay.get(k) ?? 0} non bu · ${t?.ml ?? 0} ml bu${reco ? ` / dose ${reco}` : ''} · ${t?.count ?? 0} bib.`,
    }
  })

  // Sein : minutes et nombre de tétées par jour.
  const breastDay = new Map<string, { min: number; n: number }>()
  // Un chrono resté lancé (oubli) ne compte que pour une heure au plus.
  const bSec = (f: Feed) => {
    const b = breastSecs(f, f.breastStart ? new Date(Math.min(now.getTime(), new Date(f.breastStart).getTime() + 3600000)) : now)
    return b.L + b.R || (f.breastMin ?? 0) * 60
  }
  const evDay = new Map<string, PDay['ev']>()
  for (const f of sorted) {
    const k0 = dayKey(f.ts)
    if (k0 >= from && k0 <= to) {
      const d = new Date(f.ts)
      const list = evDay.get(k0) ?? []
      list.push({ h: d.getHours() + d.getMinutes() / 60, ml: f.bottleMl, w: f.preparedMl != null && !isOpen(f) ? Math.max(0, f.preparedMl - f.bottleMl) : 0, bMin: bSec(f) / 60 })
      evDay.set(k0, list)
    }
    const sec = bSec(f)
    if (sec <= 0) continue
    const k = dayKey(f.ts)
    const e = breastDay.get(k) ?? { min: 0, n: 0 }
    e.min += sec / 60
    e.n += 1
    breastDay.set(k, e)
  }
  const pdays: PDay[] = items.map((it) => {
    const d = dayStart(it.key)
    const e = breastDay.get(it.key)
    return {
      key: it.key,
      label: it.label,
      long: d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }),
      ml: it.value,
      waste: it.extra ?? 0,
      reco: it.target ?? null,
      count: totals.get(it.key)?.count ?? 0,
      bMin: e?.min ?? 0,
      bN: e?.n ?? 0,
      ev: evDay.get(it.key) ?? [],
      today: it.key === today,
    }
  })
  const bKeys = keys.filter((k) => breastDay.has(k))
  const bFull = bKeys.filter((k) => k !== today)
  const bBase = bFull.length ? bFull : bKeys
  const bTotMin = bKeys.reduce((a, k) => a + breastDay.get(k)!.min, 0)
  const bTotN = bKeys.reduce((a, k) => a + breastDay.get(k)!.n, 0)
  // Totaux de la période affichée (jour, semaine, mois ou tout).
  const tBu = pdays.reduce((a, d) => a + d.ml, 0)
  const tWaste = pdays.reduce((a, d) => a + d.waste, 0)
  const tCount = pdays.reduce((a, d) => a + d.ev.filter((e) => e.ml > 0 || e.w > 0).length, 0)
  const totLabel = range === 'jour' ? 'de la journée' : range === 'semaine' ? 'de la semaine' : range === 'mois' ? 'du mois' : 'depuis le début'
  const bAvgMin = bBase.length ? bBase.reduce((a, k) => a + breastDay.get(k)!.min, 0) / bBase.length : 0
  const bAvgN = bBase.length ? bBase.reduce((a, k) => a + breastDay.get(k)!.n, 0) / bBase.length : 0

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

  const CHARTS = ['totals', 'main', 'bibChart', 'wasteChart', 'breast']
  const withCharts = (o: string[]) => {
    if (!o.length) return o
    const rest = o.filter((id) => !CHARTS.includes(id))
    const at = Math.max(0, o.indexOf(o.includes('totals') ? 'totals' : 'main'))
    // Les 4 graphes déjà rangés par l'utilisateur gardent leur ordre ; sinon ordre par défaut.
    const charts = CHARTS.every((id) => o.includes(id)) ? o.filter((id) => CHARTS.includes(id)) : CHARTS
    return [...rest.slice(0, at), ...charts, ...rest.slice(at)]
  }
  const ONLY: Record<string, Only | undefined> = { main: undefined, bibChart: 'bib', wasteChart: 'waste', breast: 'sein' }
  const chartCard = (id: string, title: string, foot?: React.ReactNode) => {
    const view = s.statsViews[id] ?? s.chartView
    const onView = (v: ChartView) => setStatsView(id, v)
    const only = ONLY[id]
    return {
      id,
      node: (
        <>
          <h2>{title}</h2>
          {range === 'jour' ? (
            <DayChart rows={rowsForDay(sorted, day, s.settings.intervalMin)} target={only ? null : recommendedMl(s.settings, dayStart(day))} nowH={day === today ? now.getHours() + now.getMinutes() / 60 : null} view={view} onView={onView} only={only} />
          ) : (
            <PeriodChart days={pdays} view={view} onView={onView} only={only} />
          )}
          {id === 'wasteChart' && range !== 'jour' && <div className="muted" style={{ marginTop: 6 }}>Non bu : {fmtMl(waste.wasted)} sur la période · {fmtMl(wasteAll)} depuis le début</div>}
          {foot}
        </>
      ),
    }
  }

  return (
    <div className="page">
      <div className="topbar"><h1>Statistiques</h1></div>
      <div className="stats-head">
      <div className="seg" role="tablist">
        {RANGES.map((r) => (
          <button key={r.id} role="tab" aria-selected={range === r.id} className={range === r.id ? 'on' : ''} onClick={() => pick(r.id)}>{r.label}</button>
        ))}
      </div>
      {range === 'jour' && (
        <div className="daynav period-nav">
          <button className="step" aria-label="Jour précédent" disabled={day <= first} onClick={() => setDay(addDays(day, -1))}>‹</button>
          <button className="daynav-mid" onClick={() => setDay(today)} aria-label="Revenir à aujourd’hui">
            <b>{fmtD(day, { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, (c) => c.toUpperCase())}</b>
            <span>{day === today ? 'aujourd’hui' : day === addDays(today, -1) ? 'hier' : `il y a ${Math.round((dayStart(today).getTime() - dayStart(day).getTime()) / 86400000)} jours`}</span>
          </button>
          <button className="step" aria-label="Jour suivant" disabled={day >= today} onClick={() => setDay(addDays(day, 1))}>›</button>
        </div>
      )}
      {(range === 'semaine' || range === 'mois') && (
        <div className="daynav period-nav">
          <button className="step" aria-label={range === 'semaine' ? 'Semaine précédente' : 'Mois précédent'} disabled={!canPrev} onClick={() => setOff(off + 1)}>‹</button>
          <button className="daynav-mid" onClick={() => setOff(0)} aria-label="Revenir à la période en cours">
            <b>{navLabel}</b>
            <span>{navSub}</span>
          </button>
          <button className="step" aria-label={range === 'semaine' ? 'Semaine suivante' : 'Mois suivant'} disabled={off === 0} onClick={() => setOff(off - 1)}>›</button>
        </div>
      )}

      </div>

      <SortableCards
        order={withCharts(s.statsOrder)}
        onOrder={setStatsOrder}
        cards={[
          {
            id: 'totals',
            node: (
              <>
          <h2>Totaux {totLabel}</h2>
          <div className="tot-grid">
            <span><b className="num">{mlParts(tBu)[0]} <small>{mlParts(tBu)[1]}</small></b><small className="muted">bu</small></span>
            <span className="w"><b className="num">{mlParts(tWaste)[0]} <small>{mlParts(tWaste)[1]}</small></b><small className="muted">non bu</small></span>
            <span className="s"><b className="num">{fmtMin(bTotMin)}</b><small className="muted">sein</small></span>
          </div>
          <div className="muted tot-sub">
            {fmtMl(tBu + tWaste)} préparés · {tCount} biberon{tCount > 1 ? 's' : ''} · {bTotN} tétée{bTotN > 1 ? 's' : ''}
          </div>
              </>
            ),
          },
          chartCard('main', 'Biberon, sein et non bu'),
          chartCard('bibChart', 'Biberon'),
          chartCard('wasteChart', 'Lait non bu'),
          chartCard('breast', 'Sein', (
            bKeys.length ? (
              <div className="breast-sum">
                <span><b className="num">{fmtMin(bAvgMin)}</b><small className="muted">{range === 'jour' ? 'ce jour' : 'par jour'}</small></span>
                <span><b className="num">{range === 'jour' ? bTotN : bAvgN.toFixed(1).replace('.', ',')}</b><small className="muted">{range === 'jour' ? 'tétées' : 'tétées/jour'}</small></span>
                <span><b className="num">{bTotN ? fmtMin(bTotMin / bTotN) : '—'}</b><small className="muted">par tétée</small></span>
                {range !== 'jour' && <span><b className="num">{fmtMin(bTotMin)}</b><small className="muted">au total</small></span>}
              </div>
            ) : null
          )),
          {
            id: 'givers',
            title: 'Biberons · qui les donne',
            node: (() => {
              const { givers, paper, total } = bottleGivers(inRange)
              const nDays = Math.max(1, new Set(inRange.filter((f) => f.author && f.author !== 'Papier').map((f) => dayKey(f.ts))).size)
              const colors = ['#9b6bd6', 'var(--accent)', '#e0a040']
              return (
                <>
                  <h2>Biberons · qui les donne</h2>
                  {total === 0 ? (
                    <div className="muted">Aucun biberon attribué sur la période.</div>
                  ) : (
                    <>
                      {givers.map((g, i) => (
                        <div key={g.name} className="giv-row">
                          <b>{g.name}</b>
                          <div className="giv-bar"><i style={{ width: `${(g.count / total) * 100}%`, background: colors[i % colors.length] }} /></div>
                          <span className="num">{Math.round((g.count / total) * 100)} % · {g.count}</span>
                        </div>
                      ))}
                      <div className="giv-k">
                        <span><b className="num">{givers.map((g) => g.night).join(' / ')}</b><small className="muted">nuit 21h-6h</small></span>
                        <span><b className="num">{givers.map((g) => fmtMl(g.ml)).join(' / ')}</b><small className="muted">lait donné</small></span>
                        <span><b className="num">{givers.map((g) => (g.count / nDays).toFixed(1).replace('.', ',')).join(' / ')}</b><small className="muted">biberons / jour</small></span>
                      </div>
                      <div className="muted giv-foot">
                        {givers.map((g) => g.name).join(' / ')} · le sein n'est pas compté{paper ? ` · ${paper} biberon${paper > 1 ? 's' : ''} papier non attribué${paper > 1 ? 's' : ''}` : ''}
                      </div>
                    </>
                  )}
                </>
              )
            })(),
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
          <div className="big num">{mlParts(waste.wasted)[0]} <small>{mlParts(waste.wasted)[1]}</small></div>
          <div className="muted">
            {waste.tracked ? `${Math.round((waste.wasted / waste.prepared) * 100)} % du préparé sur la période` : 'Aucun biberon terminé sur la période'}
            <br />Cumul depuis le début : <b style={{ color: 'var(--text)' }}>{fmtMl(wasteAll)}</b>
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
            id: 'pauses',
            node: <PauseCard sorted={sorted} keys={keys} name={name} />,
          },
          {
            id: 'stool',
            node: <StoolCard s={s} sorted={sorted} now={now} />,
          },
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
