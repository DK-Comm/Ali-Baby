import { useState } from 'react'
import { exportXlsx } from '../exportXlsx'
import { bottlesOf, dayKey, dayStart, Feed, fmtDuration, hhmm, isOpen, Row, rowsForDay } from '../model'
import { State } from '../store'

/** Une session = une carte. Chaque biberon de la session (principal + compléments) a sa propre ligne. */
function SessionCard({ r, onEdit }: { r: Row; onEdit: (f: Feed) => void }) {
  const bottles = bottlesOf(r)
  const open = isOpen(r)
  const marks = [
    { on: r.urine, label: 'Urine' },
    { on: r.stool, label: 'Selle' },
    { on: r.vitD, label: 'Vit. D' },
    { on: r.navel, label: 'Nombril' },
  ]
  return (
    <button className={`session${bottles.length > 1 ? ' multi' : ''}`} onClick={() => onEdit(r)}>
      <div className="s-head">
        <span className="s-no num">{r.no}</span>
        <b className="s-time num">{hhmm(r.ts)}</b>
        <span className="s-meta">
          {r.lapsMin != null ? `laps ${fmtDuration(r.lapsMin)}` : 'premier biberon'} · prochain {hhmm(r.nextAt)}
        </span>
        <span className="s-author">{r.author}</span>
      </div>

      {bottles.length > 0 && (
        <div className="s-bottles num">
          <div className="s-row head"><span /><span>Préparé</span><span>Bu</span><span>Reste</span></div>
          {bottles.map((b, i) => (
            <div key={i} className="s-row">
              <span className="s-name">
                {i === 0 ? 'Biberon' : `Complément ${i}`}
                {i > 0 && b.ts ? <small> · {hhmm(b.ts)}</small> : null}
              </span>
              <span>{b.preparedMl} ml</span>
              <span><b>{b.drunkMl == null ? 'en cours' : `${b.drunkMl} ml`}</b></span>
              <span>{b.drunkMl == null ? '—' : `${b.preparedMl - b.drunkMl} ml`}</span>
            </div>
          ))}
          {bottles.length > 1 && (
            <div className="s-row total">
              <span className="s-name">Total session</span>
              <span>{r.preparedMl} ml</span>
              <span><b>{open ? 'en cours' : `${r.bottleMl} ml`}</b></span>
              <span>{open ? '—' : `${(r.preparedMl ?? 0) - r.bottleMl} ml`}</span>
            </div>
          )}
        </div>
      )}

      <div className="s-foot">
        <div className="tags">
          {marks.map((m) => (
            <span key={m.label} className={`tag${m.on ? ' yes' : ' no'}`}>{m.on ? '✓ ' : ''}{m.label}</span>
          ))}
          {r.breastMin > 0 && <span className="tag yes">Sein {r.breastMin} min</span>}
          {r.tempC != null && <span className="tag yes">{String(r.tempC).replace('.', ',')} °C</span>}
        </div>
        <span className="s-cumul num">cumul {r.cumulMl} ml</span>
      </div>
      {r.notes && <div className="s-notes">{r.notes}</div>}
    </button>
  )
}

export function Journal({ s, sorted, onEdit }: { s: State; sorted: Feed[]; onEdit: (f: Feed) => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const days = [...new Set(sorted.map((f) => dayKey(f.ts)))].reverse()
  const doExport = async () => {
    setBusy(true)
    setErr('')
    try {
      await exportXlsx(sorted, s.settings)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="page">
      <div className="topbar">
        <h1>Journal</h1>
        <button className="btn primary" onClick={doExport} disabled={busy || !sorted.length}>Exporter .xlsx</button>
      </div>
      {err && <div className="note err">{err}</div>}
      {days.length === 0 && <div className="card muted">Aucune donnée pour l’instant.</div>}
      {days.map((d) => {
        const rows = rowsForDay(sorted, d, s.settings.intervalMin)
        const nbBottles = rows.reduce((a, r) => a + bottlesOf(r).length, 0)
        return (
          <section key={d} className="day">
            <div className="day-head">
              <b>{dayStart(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</b>
              <span className="muted num">
                {rows[rows.length - 1].cumulMl} ml · {rows.length} session{rows.length > 1 ? 's' : ''} · {nbBottles} biberon{nbBottles > 1 ? 's' : ''}
              </span>
            </div>
            {[...rows].reverse().map((r) => <SessionCard key={r.id} r={r} onEdit={onEdit} />)}
          </section>
        )
      })}
    </div>
  )
}
