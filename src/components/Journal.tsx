import { useState } from 'react'
import { exportXlsx } from '../exportXlsx'
import { bottlesOf, dayKey, dayStart, Feed, fmtDuration, hhmm, isOpen, rowsForDay } from '../model'
import { State } from '../store'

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
  const x = (b: boolean) => (b ? '✓' : '')
  return (
    <div className="page">
      <div className="topbar">
        <h1>Journal</h1>
        <button className="btn primary" onClick={doExport} disabled={busy || !sorted.length}>Exporter .xlsx</button>
      </div>
      {err && <div className="note err">{err}</div>}
      <div className="card">
        {days.length === 0 && <div className="muted">Aucune donnée pour l’instant.</div>}
        <div className="table-wrap">
          <table className="journal num">
            {days.length > 0 && (
              <thead>
                <tr>
                  <th>N°</th><th>Laps</th><th>Heure</th><th>Sein</th><th>Préparé</th><th>Bu</th><th>Reste</th><th>Cumul</th><th>Prochain</th>
                  <th>Selle</th><th>Urine</th><th>Vit. D</th><th>Nombril</th><th>Temp.</th><th>Saisi par</th><th>Observations</th>
                </tr>
              </thead>
            )}
            <tbody>
              {days.map((d) => {
                const rows = rowsForDay(sorted, d, s.settings.intervalMin)
                const total = rows[rows.length - 1].cumulMl
                return [
                  <tr key={d} className="dayrow">
                    <td colSpan={16}>
                      {dayStart(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} · {total} ml
                    </td>
                  </tr>,
                  ...rows.map((r) => (
                    <tr key={r.id} onClick={() => onEdit(r)}>
                      <td>{r.no}</td>
                      <td>{r.lapsMin != null ? fmtDuration(r.lapsMin) : ''}</td>
                      <td><b>{hhmm(r.ts)}</b></td>
                      <td>{r.breastMin ? `${r.breastMin} min` : ''}</td>
                      <td>{r.preparedMl ? `${r.preparedMl} ml${bottlesOf(r).length > 1 ? ` (${bottlesOf(r).length} bib.)` : ''}` : ''}</td>
                      <td>{isOpen(r) ? 'en cours' : r.bottleMl ? `${r.bottleMl} ml` : ''}</td>
                      <td>{!isOpen(r) && r.preparedMl ? `${r.preparedMl - r.bottleMl} ml` : ''}</td>
                      <td>{r.cumulMl} ml</td>
                      <td>{hhmm(r.nextAt)}</td>
                      <td>{x(r.stool)}</td><td>{x(r.urine)}</td><td>{x(r.vitD)}</td><td>{x(r.navel)}</td>
                      <td>{r.tempC != null ? `${String(r.tempC).replace('.', ',')} °C` : ''}</td>
                      <td>{r.author}</td>
                      <td>{r.notes}</td>
                    </tr>
                  )),
                ]
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
