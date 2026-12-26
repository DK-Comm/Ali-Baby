import { useBackClose } from '../backStack'
import { DiaperCard } from '../diaper/Diapers'
import { AlarmWarning } from './AlarmCheck'
import { lastMeal, bottlesOf, breastSecs, dayKey, dutyList, dutyNames, Feed, fmtAgeExact, fmtDuration, fmtMl, hhmm, isOpen, myNextFeedAt, predictNext, sameName, slotTimes, toggleDuty, wasteByDay, recommendedMl, Row, rowsForDay, fmtDur } from '../model'
import { Fragment, useEffect, useState } from 'react'
import { liveMeasures, METRICS, series, trend } from '../growth/model'
import { RemindersEditor } from './Reminders'
import { saveSettings, setAlarmOpen, setListOpen, setUpcomingOpen, setChartOpen, setChartView, setAlarmSound, setAlarmVolume, setHomeHidden, setHomeOrder, setPrepMin, State, toggleTheme } from '../store'
import { CardDef, SortableCards } from './SortableCards'
import { DayChart } from './Charts'

const Bell = ({ off }: { off?: boolean }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {off ? (
      <>
        <path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5" />
        <path d="M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7" />
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        <path d="m2 2 20 20" />
      </>
    ) : (
      <>
        <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      </>
    )}
  </svg>
)

/** Son de l'alarme : interrupteur son / vibreur + volume (réglette en triangle). Propre à ce téléphone. */
const SoundControl = ({ on, volume }: { on: boolean; volume: number }) => (
  <div className={`sound${on ? ' on' : ''}`}>
    <label className="sound-top">
      <Bell off={!on} />
      <span>{on ? 'Son' : 'Vibreur'}</span>
      <input type="checkbox" role="switch" className="switch" checked={on} aria-label="Son de l'alarme" onChange={(e) => setAlarmSound(e.target.checked)} />
    </label>
    <div className="sound-vol">
      <span className="wedge" style={{ ['--v' as string]: `${volume}%` }}>
        <input
          type="range"
          min={10}
          max={100}
          step={10}
          value={volume}
          disabled={!on}
          aria-label="Volume de l'alarme"
          onChange={(e) => setAlarmVolume(Number(e.target.value))}
        />
      </span>
      <b className="num">{volume} %</b>
    </div>
  </div>
)

const Moon = () => (
  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" />
  </svg>
)
const SmallBell = () => (
  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
    <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
  </svg>
)

/**
 * Biberons à venir (18 h) : heure, quantité estimée, heure d'alarme, et qui le donne.
 * Un prénom choisi : seul son téléphone sonne pour ce biberon. Aucun : les deux.
 */
function Upcoming({ s, sorted, now, folded }: { s: State; sorted: Feed[]; now: Date; folded?: boolean }) {
  const slots = slotTimes(sorted, s.settings.intervalMin)
  if (!slots.length) return <div className="muted">Après le premier biberon enregistré.</div>
  const who = dutyList(sorted, s.settings.duty)
  const me = s.profile?.name ?? ''
  const names = dutyNames(sorted, me, now)
  const last = sorted[sorted.length - 1]
  const mls = slots.map((t) => predictNext(sorted, s.settings, t).prepareMl)
  const total = mls.reduce((a, b) => a + b, 0)
  const diff = Math.round((slots[0].getTime() - now.getTime()) / 60000)
  const hours = Math.round((slots[slots.length - 1].getTime() - new Date(last.ts).getTime()) / 3600000)
  const color = (n: string) => (names.findIndex((x) => sameName(x, n)) === 1 ? 'b' : 'a')
  if (folded) {
    const giver = who[0] ?? ''
    return (
      <div className="muted list-sum">
        {hhmm(slots[0].toISOString())} · ≈ {mls[0]} ml{giver ? ` · ${giver}` : ''} — puis {slots.slice(1, 4).map((t) => hhmm(t.toISOString())).join(', ')} · ≈ {fmtMl(total)} sur {hours} h
      </div>
    )
  }
  return (
    <>
      <div className="muted up-sub">
        {diff >= 0 ? `Prochain dans ${fmtDuration(diff)}` : `En retard de ${fmtDuration(-diff)}`} · depuis le biberon de {hhmm(last.ts)}
      </div>
      <div className="up-list">
        {slots.map((t, i) => {
          const alarm = new Date(t.getTime() - s.prepMin * 60000)
          const h = alarm.getHours()
          const night = h >= 22 || h < 6
          return (
            <div key={i} className={`up-row${i === 0 ? ' first' : ''}${t < now ? ' late' : ''}`}>
              <b className="up-time num">{hhmm(t)}</b>
              <span className="up-mid">
                <b className="num">{mls[i] ? `≈ ${mls[i]} ml` : '—'}</b>
                <small className="num">
                  {night ? <Moon /> : <SmallBell />} {hhmm(alarm)} · {who[i] || 'les deux'}
                </small>
              </span>
              <span className="up-who">
                {names.map((n) => {
                  const on = !!who[i] && sameName(who[i], n)
                  return (
                    <button
                      key={n}
                      className={`who-btn ${color(n)}${on ? ' on' : ''}`}
                      aria-pressed={on}
                      onClick={() => saveSettings({ duty: toggleDuty(sorted, s.settings.duty, i, n) })}
                    >
                      {n}
                    </button>
                  )
                })}
              </span>
            </div>
          )
        })}
      </div>
      <div className="muted up-note">
        Aucun prénom choisi : les deux téléphones sonnent. Un prénom choisi : seul son téléphone sonne, l’alarme de l’autre est annulée. Nouvel appui : on revient aux deux.
      </div>
      <div className="up-foot">
        <span className="muted">{slots.length} biberons sur {hours} h</span>
        <b className="num">≈ {fmtMl(total)} à prévoir</b>
      </div>
    </>
  )
}

const CHECKS: { key: 'urine' | 'stool' | 'vitD' | 'navel'; label: string }[] = [
  { key: 'urine', label: 'Urine' },
  { key: 'stool', label: 'Selle' },
  { key: 'vitD', label: 'Vit. D' },
  { key: 'navel', label: 'Nombril' },
]

/**
 * Résumé du jour : deux lignes par session (heure, auteur, bu / cases, cumul), une troisième seulement s'il y a
 * un complément, du sein, une température ou une note. Le laps s'affiche entre deux sessions. Le détail est dans le journal.
 */
/** Temps écoulé depuis le début du dernier biberon, mis à jour chaque seconde. */
/** Deux chronos du dernier repas : depuis son début (fréquence des repas) et depuis sa fin (temps de pause). */
function SinceLast({ meal }: { meal: NonNullable<ReturnType<typeof lastMeal>> }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const since = (d: Date) => fmtDur(Math.max(0, Math.floor((now - d.getTime()) / 1000)))
  const dur = meal.end ? fmtDur(Math.max(0, Math.round((meal.end.getTime() - meal.start.getTime()) / 1000))) : null
  return (
    <div className="f-since num" aria-live="off">
      <div className="fs-row"><span>Depuis le début du dernier repas <small>{meal.kind} · {hhmm(meal.start.toISOString())}</small></span><b>{since(meal.start)}</b></div>
      <div className="fs-row"><span>Depuis la fin <small>{meal.running ? 'repas en cours' : meal.end ? `${hhmm(meal.end.toISOString())} · durée ${dur}` : 'fin non notée'}</small></span><b>{meal.running ? 'en cours' : meal.end ? since(meal.end) : '—'}</b></div>
    </div>
  )
}

export function FeedList({ rows, onEdit }: { rows: Row[]; onEdit: (f: Feed) => void }) {
  return (
    <div className="feeds">
      {[...rows].reverse().map((r, i, all) => {
        const open = isOpen(r)
        const nb = bottlesOf(r).length
        const sein = breastSecs(r, new Date(r.ts))
        const extra = [
          nb > 1 ? `${nb - 1} complément${nb > 2 ? 's' : ''}` : null,
          r.breastMin ? `sein ${fmtDur(sein.L + sein.R)}` : null,
          r.tempC != null ? `${String(r.tempC).replace('.', ',')} °C` : null,
          r.notes ? 'note' : null,
        ].filter(Boolean)
        return (
          <Fragment key={r.id}>
            <button className="feed" onClick={() => onEdit(r)}>
              <span className="f-l1 num">
                <span className="no">{r.no}</span>
                <b className="time">{hhmm(r.ts)}</b>
                <span className="f-who">{r.author}</span>
                {open && <span className="f-live">en cours</span>}
                <span className="f-qty">{open ? <>{r.preparedMl} ml <small>prép.</small></> : r.bottleMl ? `${r.bottleMl} ml` : '—'}</span>
              </span>
              <span className="f-l2">
                <span className="f-checks">
                  {CHECKS.map((c) => (
                    <span key={c.key} className={`s-ck${r[c.key] ? ' on' : ''}`}>{r[c.key] ? '✓ ' : ''}{c.label}</span>
                  ))}
                </span>
                <span className="f-cum num">cumul {r.cumulMl}</span>
              </span>
              {extra.length > 0 && <span className="f-l3 num">{extra.join(' · ')}</span>}
            </button>
            {r.lapsMin != null && (
              <div className="f-laps num">{i === all.length - 1 ? 'laps depuis la veille' : 'laps'} <b>{fmtDuration(r.lapsMin)}</b></div>
            )}
          </Fragment>
        )
      })}
    </div>
  )
}

export function SyncChip({ s }: { s: State }) {
  const local = !s.profile?.token
  const st = s.sync.status
  const cls = local ? 'off' : st === 'busy' ? 'busy' : st === 'offline' ? 'off' : st === 'error' ? 'err' : ''
  const label = local ? 'Local' : st === 'busy' ? 'Synchro…' : st === 'offline' ? 'Hors ligne' : st === 'error' ? 'Erreur synchro' : 'Synchro'
  return (
    <span className="chip" title={s.sync.error ?? ''}>
      <span className={`dot ${cls}`} />
      {label} · {s.profile?.name}
    </span>
  )
}

interface HomeProps {
  s: State
  sorted: Feed[]
  now: Date
  onEdit: (f: Feed) => void
  goSettings: () => void
}

/** Carte Couches (nouvelle) : glissée après « Biberons à venir » dans un ordre déjà personnalisé. */
const withDiapers = (o: string[]) => {
  if (o.includes('diapers')) return o
  const i = o.indexOf('upcoming')
  return i < 0 ? ['diapers', ...o] : [...o.slice(0, i + 1), 'diapers', ...o.slice(i + 1)]
}

export function Home({ s, sorted, now, onEdit, goSettings }: HomeProps) {
  const today = dayKey(now)
  const rows = rowsForDay(sorted, today, s.settings.intervalMin)
  const total = rows.length ? rows[rows.length - 1].cumulMl : 0
  const meal = lastMeal(sorted)
  const reco = recommendedMl(s.settings, now)
  const last = sorted[sorted.length - 1]
  const nextAt = last ? new Date(new Date(last.ts).getTime() + s.settings.intervalMin * 60000) : null
  const diffMin = nextAt ? Math.round((nextAt.getTime() - now.getTime()) / 60000) : 0
  const pred = predictNext(sorted, s.settings, nextAt && nextAt > now ? nextAt : now)
  const age = fmtAgeExact(s.settings.birthDate, s.settings.birthTime, now)
  const vitD = rows.some((r) => r.vitD)
  const wasteMap = wasteByDay(sorted)
  const wasteToday = wasteMap.get(today) ?? 0
  const wasteAll = [...wasteMap.values()].reduce((a, b) => a + b, 0)
  const dateLabel = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })

  // Alarme de CE téléphone : premier biberon sans prénom ou avec le sien (tour de garde).
  const slots = slotTimes(sorted, s.settings.intervalMin)
  const who = dutyList(sorted, s.settings.duty)
  const myAt = myNextFeedAt(slots, who, s.profile?.name ?? '')
  const alarmAt = myAt ? new Date(myAt.getTime() - s.prepMin * 60000) : null
  const otherFirst = !!who[0] && !sameName(who[0], s.profile?.name ?? '')
  const weight = trend(series(liveMeasures(s.measures), 'weightG'))
  const [editing, setEditing] = useState(false)
  const [remOpen, setRemOpen] = useState(false)
  useBackClose(remOpen, () => setRemOpen(false))
  useBackClose(editing, () => setEditing(false))
  const dark = s.theme === 'dark' || (s.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
  const cards: CardDef[] = [
    {
      id: 'next',
      title: 'Prochain biberon',
      node: (
        <>
          <h2>Prochain biberon</h2>
          <AlarmWarning onFix={goSettings} />
          {nextAt ? (
            <div className="nx-top">
              <div>
                <div className="big num">{hhmm(nextAt)}</div>
                <div className={`muted${diffMin < 0 ? ' late' : ''}`}>
                  {diffMin >= 0 ? `dans ${fmtDuration(diffMin)}` : `en retard de ${fmtDuration(-diffMin)}`}
                </div>
              </div>
              {pred.prepareMl > 0 && (
                <div className="nx-prep">
                  <small className="muted">à préparer</small>
                  <b className="num">{pred.prepareMl} ml</b>
                </div>
              )}
            </div>
          ) : (
            <div className="muted">Après le premier biberon enregistré</div>
          )}
          <button className="nx-alarm" aria-expanded={s.alarmOpen} onClick={() => setAlarmOpen(!s.alarmOpen)}>
            <Bell off={!s.alarmSound} />
            <span>
              <b className="num">{alarmAt ? hhmm(alarmAt) : '—'}</b>{' '}
              <span className="muted">
                {alarmAt ? (alarmAt > now ? (s.alarmSound ? 'alarme sonore' : 'vibreur seul') : 'alarme passée') : slots.length ? 'aucune : biberons attribués à l’autre parent' : 'alarme après le premier biberon'}
              </span>
              {alarmAt && alarmAt > now && <small className="nx-left num">dans {fmtDuration(Math.round((alarmAt.getTime() - now.getTime()) / 60000))}</small>}
              {otherFirst && slots[0] && <small className="muted nx-who">{who[0]} donne celui de {hhmm(slots[0])}</small>}
            </span>
            <svg className="nx-chev" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </button>
          {s.alarmOpen && (<>
          <SoundControl on={s.alarmSound} volume={s.alarmVolume} />
          <div className="row between prep">
            <button className="step sm" aria-label="Préparation : 5 minutes de moins" disabled={s.prepMin <= 0} onClick={() => setPrepMin(s.prepMin - 5)}>−</button>
            <span className="prep-v"><b className="num">{s.prepMin} min</b><small>préparation (alarme avant le biberon)</small></span>
            <button className="step sm" aria-label="Préparation : 5 minutes de plus" disabled={s.prepMin >= 60} onClick={() => setPrepMin(s.prepMin + 5)}>+</button>
          </div>
          <button className="lead" onClick={() => setRemOpen(true)} aria-label="Modifier les rappels">
            <span className="muted">Notifications</span>
            <span className="tags">
              {s.reminders.length === 0 && <span className="tag">aucune</span>}
              {s.reminders.map((m) => <span key={m} className="tag yes">{m ? `−${m} min` : 'à l’heure'}</span>)}
            </span>
          </button>
          </>)}
        </>
      ),
    },
    {
      id: 'upcoming',
      title: 'Biberons à venir',
      node: (
        <>
          <button type="button" className="list-head" aria-expanded={s.upcomingOpen !== false} onClick={() => setUpcomingOpen(s.upcomingOpen === false)}>
            <h2>Biberons à venir</h2>
            <svg className="nx-chev" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </button>
          <Upcoming s={s} sorted={sorted} now={now} folded={s.upcomingOpen === false} />
        </>
      ),
    },
    {
      id: 'diapers',
      title: 'Couches',
      node: <DiaperCard s={s} sorted={sorted} now={now} />,
    },
    {
      id: 'today',
      title: 'Aujourd’hui',
      half: true,
      node: (
        <>
          <h2>Aujourd’hui</h2>
          <div className="big num">
            {total} <small>{reco ? `/ ${reco} ml` : 'ml'}</small>
          </div>
          {reco ? (
            <>
              <div className="meter" role="meter" aria-valuemin={0} aria-valuemax={reco} aria-valuenow={total}>
                <i style={{ width: `${Math.min(100, (total / reco) * 100)}%` }} />
              </div>
              <div className="muted">
                {Math.round((total / reco) * 100)} % de la dose · {rows.length} biberon{rows.length > 1 ? 's' : ''}
              </div>
              <div className="muted">Non bu : {wasteToday} ml · cumul {fmtMl(wasteAll)}</div>
            </>
          ) : (
            <button className="btn ghost" style={{ padding: '8px 0', textAlign: 'left' }} onClick={goSettings}>
              Renseigner la date de naissance pour la dose
            </button>
          )}
        </>
      ),
    },
    {
      id: 'chart',
      title: 'Consommation du jour',
      node: (
        <>
        <button type="button" className="list-head" aria-expanded={s.chartOpen !== false} onClick={() => setChartOpen(s.chartOpen === false)}>
          <h2>Consommation du jour</h2>
          <svg className="nx-chev" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
        {s.chartOpen === false ? (
          <div className="muted list-sum">{rows.length ? `${fmtMl(total)} bus${reco ? ` / ${fmtMl(reco)} recommandés` : ''} · ${rows.length} session${rows.length > 1 ? 's' : ''}` : 'Rien pour l’instant aujourd’hui.'}</div>
        ) : (
          <DayChart rows={rows} target={reco} nowH={now.getHours() + now.getMinutes() / 60} view={s.chartView} onView={setChartView} />
        )}
        </>
      ),
    },
    {
      id: 'list',
      title: 'Biberons du jour',
      node: (
        <>
        <button type="button" className="list-head" aria-expanded={s.listOpen} onClick={() => setListOpen(!s.listOpen)}>
          <h2>Biberons du jour</h2>
          <span className="tag">{vitD ? 'Vit. D donnée ✓' : 'Vit. D à donner'}</span>
          <svg className="nx-chev" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
        {meal && <SinceLast meal={meal} />}
        {!s.listOpen ? (
          <div className="muted list-sum">{rows.length ? `${rows.length} session${rows.length > 1 ? 's' : ''} · ${fmtMl(total)} bus` : 'Rien pour l’instant aujourd’hui.'}</div>
        ) : rows.length ? <FeedList rows={rows} onEdit={onEdit} /> : <div className="muted">Rien pour l’instant aujourd’hui.</div>}
        </>
      ),
    },
    {
      id: 'waste',
      half: true,
      title: 'Lait non bu',
      node: (
        <>
          <h2>Lait non bu</h2>
          <div className="big num">{wasteToday} <small>ml</small></div>
          <div className="muted">aujourd’hui · cumul {fmtMl(wasteAll)}</div>
        </>
      ),
    },
    {
      id: 'weight',
      half: true,
      title: 'Poids',
      node: (
        <>
          <h2>Poids</h2>
          {weight ? (
            <>
              <div className="big num">{METRICS[0].fmt(weight.last.value).replace(' kg', '')} <small>kg</small></div>
              <div className="muted">
                {weight.delta != null ? `${weight.delta >= 0 ? '+' : '−'}${METRICS[0].fmtDelta(Math.abs(weight.delta))} en ${weight.days} j` : 'première pesée'}
              </div>
            </>
          ) : (
            <div className="muted">Aucune pesée (onglet Poids)</div>
          )}
        </>
      ),
    },
  ]

  return (
    <div className="page">
      <div className="topbar">
        <div>
          <h1>{s.settings.babyName || 'Ali-Baby'}</h1>
          {age && <div className="age">{age}</div>}
          <div className="sub">{dateLabel}</div>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <SyncChip s={s} />
          <button className="iconbtn" onClick={toggleTheme} aria-label={dark ? 'Passer en thème clair' : 'Passer en thème sombre'}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              {dark ? (
                <>
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                </>
              ) : (
                <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" />
              )}
            </svg>
          </button>
        </div>
      </div>

      <SortableCards
        cards={cards.filter((c) => !s.homeHidden.includes(c.id))}
        order={withDiapers(s.homeOrder.length ? s.homeOrder : ['next', 'upcoming', 'diapers', 'today', 'chart', 'list'])}
        onOrder={setHomeOrder}
        editing={false}
        onRemove={(id) => setHomeHidden([...s.homeHidden, id])}
      />
      {editing && (() => {
        const base = withDiapers(s.homeOrder.length ? s.homeOrder : ['next', 'upcoming', 'diapers', 'today', 'chart', 'list'])
        const order = [...base.filter((id) => cards.some((c) => c.id === id)), ...cards.map((c) => c.id).filter((id) => !base.includes(id))]
        const move = (i: number, d: number) => {
          const o = [...order]
          const j = i + d
          if (j < 0 || j >= o.length) return
          ;[o[i], o[j]] = [o[j], o[i]]
          setHomeOrder(o)
        }
        return (
          <div className="gq-back" onClick={() => setEditing(false)}>
            <div className="gq hc" role="dialog" aria-label="Personnaliser l’accueil" onClick={(e) => e.stopPropagation()}>
              <div className="gq-h">
                <b>Personnaliser l’accueil</b>
                <button className="gq-x" aria-label="Fermer" onClick={() => setEditing(false)}>✕</button>
              </div>
              <div className="muted hc-hint">Coche les cartes à afficher ; les flèches changent leur ordre (tu peux aussi déplacer une carte par sa poignée sur l’accueil).</div>
              <div className="hc-list">
                {order.map((id, i) => {
                  const c = cards.find((x) => x.id === id)!
                  const on = !s.homeHidden.includes(id)
                  return (
                    <div key={id} className={`hc-row${on ? '' : ' off'}`}>
                      <label className="hc-name">
                        <input type="checkbox" checked={on} onChange={() => setHomeHidden(on ? [...s.homeHidden, id] : s.homeHidden.filter((x) => x !== id))} />
                        <span>{c.title}</span>
                      </label>
                      <button className="hc-mv" aria-label={`Monter ${c.title}`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                      <button className="hc-mv" aria-label={`Descendre ${c.title}`} disabled={i === order.length - 1} onClick={() => move(i, 1)}>↓</button>
                    </div>
                  )
                })}
              </div>
              <button className="cta" onClick={() => setEditing(false)}>Terminé</button>
            </div>
          </div>
        )
      })()}
      {remOpen && (
        <div className="gq-back" onClick={() => setRemOpen(false)}>
          <div className="gq rem-float" role="dialog" aria-label="Notifications avant le biberon" onClick={(e) => e.stopPropagation()}>
            <div className="gq-h">
              <b>Notifications avant le biberon</b>
              <button className="gq-x" aria-label="Fermer" onClick={() => setRemOpen(false)}>✕</button>
            </div>
            <RemindersEditor reminders={s.reminders} />
            <div className="muted rem-note">Une notification par rappel. Réglage propre à ce téléphone : chaque parent a les siens.</div>
            <button className="cta" onClick={() => setRemOpen(false)}>OK</button>
          </div>
        </div>
      )}
      <button className="btn ghost custom" onClick={() => setEditing(true)}>Personnaliser l’accueil</button>
    </div>
  )
}
