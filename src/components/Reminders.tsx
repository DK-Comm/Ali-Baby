import { setReminders } from '../store'

/** Liste des rappels (notifications avant le biberon) : ±5 min, supprimer, ajouter. Propre à ce téléphone. */
export function RemindersEditor({ reminders }: { reminders: number[] }) {
  return (
    <>
      {reminders.length === 0 && <div className="muted">Aucun rappel : pas de notification.</div>}
      {reminders.map((m, i) => {
        const change = (v: number) => setReminders(reminders.map((x, j) => (j === i ? v : x)))
        return (
          <div key={m} className="row between reminder">
            <span><b>{m ? `${m} min avant` : 'À l’heure du biberon'}</b></span>
            <span className="row" style={{ gap: 6 }}>
              <button className="step sm" aria-label={`Rappel ${m} min : 5 minutes de moins`} disabled={m <= 0} onClick={() => change(m - 5)}>−</button>
              <button className="step sm" aria-label={`Rappel ${m} min : 5 minutes de plus`} disabled={m >= 120} onClick={() => change(m + 5)}>+</button>
              <button className="step sm" aria-label={`Supprimer le rappel ${m} min`} onClick={() => setReminders(reminders.filter((_, j) => j !== i))}>×</button>
            </span>
          </div>
        )
      })}
      {reminders.length < 6 && (
        <button className="btn" onClick={() => setReminders([...reminders, (reminders.length ? Math.max(...reminders) : 0) + 5])}>+ Ajouter un rappel</button>
      )}
    </>
  )
}
