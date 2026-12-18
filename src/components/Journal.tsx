import { Fragment, useRef, useState } from 'react'
import { bottlesOf, breastSecs, dayKey, dayStart, Feed, fmtDur, fmtDuration, hhmm, isOpen, Row, rowsForDay, wasteByDay } from '../model'
import { State } from '../store'

const min = (secs: number) => fmtDur(secs)

/**
 * Une session = une carte : en-tête (heure, prochain, auteur), cumul du jour, puis une section encadrée par
 * thème (biberons, sein, cases) et les cadres température / observation. La ligne bleutée donne le résultat.
 */
function SessionCard({ r, onEdit }: { r: Row; onEdit: (f: Feed) => void }) {
  const bottles = bottlesOf(r)
  const open = isOpen(r)
  const multi = bottles.length > 1
  const sein = breastSecs(r, new Date())
  const marks = [
    { on: r.urine, label: 'Urine' },
    { on: r.stool, label: 'Selle' },
    { on: r.vitD, label: 'Vit. D' },
    { on: r.navel, label: 'Nombril' },
  ]
  return (
    <button className="session" onClick={() => onEdit(r)}>
      <div className="s-head">
        <span className="s-no num">{r.no}</span>
        <b className="s-time num">{hhmm(r.ts)}</b>
        <span className="s-meta num">prochain {hhmm(r.nextAt)}</span>
        <span className="s-author">{r.author}</span>
      </div>
      <div className="s-cumul num">cumul du jour <b>{r.cumulMl} ml</b></div>

      {bottles.length > 0 && (
        <div className="s-sec num">
          <div className="s-row head"><span /><span>Préparé</span><span>Non bu</span><span>Bu</span></div>
          {bottles.map((b, i) => (
            <div key={i} className={`s-row${multi ? '' : ' hl'}`}>
              <span className="s-name">{i === 0 ? 'Biberon' : `Complément ${i}`}</span>
              <span>{b.preparedMl} ml</span>
              <span>{b.drunkMl == null ? '—' : `${b.preparedMl - b.drunkMl} ml`}</span>
              <span><b>{b.drunkMl == null ? 'en cours' : `${b.drunkMl} ml`}</b></span>
            </div>
          ))}
          {multi && (
            <div className="s-row hl">
              <span className="s-name">Total</span>
              <span>{r.preparedMl} ml</span>
              <span>{open ? '—' : `${(r.preparedMl ?? 0) - r.bottleMl} ml`}</span>
              <span><b>{open ? 'en cours' : `${r.bottleMl} ml`}</b></span>
            </div>
          )}
        </div>
      )}

      {sein.L + sein.R > 0 && (
        <div className="s-sec num">
          {sein.R > 0 ? (
            <>
              {/* anciennes sessions saisies côté par côté */}
              <div className="s-row head"><span /><span>Gauche</span><span>Droit</span><span>Total</span></div>
              <div className="s-row hl">
                <span className="s-name">Sein</span>
                <span>{min(sein.L)}</span>
                <span>{min(sein.R)}</span>
                <span><b>{min(sein.L + sein.R)}</b></span>
              </div>
            </>
          ) : (
            <div className="s-row hl">
              <span className="s-name">Sein</span>
              <span />
              <span />
              <span><b>{min(sein.L)}</b></span>
            </div>
          )}
        </div>
      )}

      <div className="s-sec s-checks">
        {marks.map((m) => (
          <span key={m.label} className={`s-ck${m.on ? ' on' : ''}`}>{m.on ? '✓ ' : ''}{m.label}</span>
        ))}
      </div>

      {r.tempC != null && (
        <div className="s-box num"><small>Température</small>{String(r.tempC).replace('.', ',')} °C</div>
      )}
      {r.notes && (
        <div className="s-box"><small>Observation</small><i>« {r.notes} »</i></div>
      )}
    </button>
  )
}

/** Temps réel écoulé depuis le biberon précédent : une carte à part, entre deux sessions. */
function LapsCard({ min: m, overnight }: { min: number; overnight: boolean }) {
  return (
    <div className="laps-card">
      <span>⏱ {overnight ? 'Laps depuis le biberon de la veille' : 'Laps entre les deux biberons'}</span>
      <b className="num">{fmtDuration(m)}</b>
    </div>
  )
}

export function Journal({ s, sorted, onEdit }: { s: State; sorted: Feed[]; onEdit: (f: Feed) => void }) {
  const days = [...new Set(sorted.map((f) => dayKey(f.ts)))].reverse() // du plus récent au plus ancien
  const waste = wasteByDay(sorted)
  const [day, setDay] = useState<string | null>(null)
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const sel = day && days.includes(day) ? day : days[0]
  const idx = days.indexOf(sel)
  const older = idx >= 0 ? days[idx + 1] : undefined
  const newer = idx > 0 ? days[idx - 1] : undefined
  const rows = sel ? rowsForDay(sorted, sel, s.settings.intervalMin) : []
  const nbBottles = rows.reduce((a, r) => a + bottlesOf(r).length, 0)
  const today = dayKey(new Date())
  const label = (d: string) =>
    d === today ? 'Aujourd’hui' : d === dayKey(new Date(Date.now() - 86400000)) ? 'Hier' : dayStart(d).toLocaleDateString('fr-FR', { weekday: 'long' })
  return (
    <div className="page">
      <div className="topbar">
        <h1>Journal</h1>
        <span className="chip">{s.settings.sheetUrl ? 'Tableur Google : envoi auto' : 'Tableur Google : à relier dans Réglages'}</span>
      </div>
      {days.length === 0 && <div className="card muted">Aucune donnée pour l’instant.</div>}
      {sel && (
        <>
          <div className="daynav">
            <button className="step" aria-label="Jour précédent" disabled={!older} onClick={() => older && setDay(older)}>‹</button>
            <button className="daynav-mid" onClick={() => setDay(null)} aria-label="Revenir au jour le plus récent">
              <b>{label(sel)}</b>
              <span>{dayStart(sel).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: sel.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric' })}</span>
            </button>
            <button className="step" aria-label="Jour suivant" disabled={!newer} onClick={() => newer && setDay(newer)}>›</button>
          </div>
          <div className="daynav-sum muted num">
            {rows[rows.length - 1]?.cumulMl ?? 0} ml · {rows.length} session{rows.length > 1 ? 's' : ''} · {nbBottles} biberon{nbBottles > 1 ? 's' : ''} · non bu {waste.get(sel) ?? 0} ml
          </div>
          <section
            className="day"
            onTouchStart={(e) => (swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
            onTouchEnd={(e) => {
              const st = swipe.current
              swipe.current = null
              if (!st) return
              const dx = e.changedTouches[0].clientX - st.x
              const dy = e.changedTouches[0].clientY - st.y
              if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.5) return
              if (dx > 0 && older) setDay(older) // glisser vers la droite : jour précédent
              if (dx < 0 && newer) setDay(newer)
            }}
          >
            {[...rows].reverse().map((r, i, all) => (
              <Fragment key={r.id}>
                <SessionCard r={r} onEdit={onEdit} />
                {r.lapsMin != null && <LapsCard min={r.lapsMin} overnight={i === all.length - 1} />}
              </Fragment>
            ))}
          </section>
        </>
      )}
    </div>
  )
}
