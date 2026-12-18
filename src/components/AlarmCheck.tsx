import { useEffect, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { AlarmEvent, alarmHistory, Diagnosis, diagnose, fixSetting, PROBLEMS, problemCount, rescheduleAll, testAlarm, testReminder } from '../alarm'

/** État des réglages Android, relu à chaque retour dans l'appli. */
export function useDiagnosis() {
  const [d, setD] = useState<Diagnosis | null>(null)
  useEffect(() => {
    let alive = true
    const read = () => void diagnose().then((r) => alive && setD(r))
    read()
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        rescheduleAll()
        read()
      }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      alive = false
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [])
  return d
}

/** Bandeau d'avertissement (accueil) quand un réglage empêche l'alarme ou les rappels. */
export function AlarmWarning({ onFix }: { onFix: () => void }) {
  const n = problemCount(useDiagnosis())
  if (!n) return null
  return (
    <button className="alarm-warn" onClick={onFix}>
      ⚠ Alarme ou rappels bloqués : {n} réglage{n > 1 ? 's' : ''} Android à faire
    </button>
  )
}

/** Carte Réglages : diagnostic + essais. */
export function AlarmCheck() {
  const d = useDiagnosis()
  const [msg, setMsg] = useState('')
  const [log, setLog] = useState<AlarmEvent[]>([])
  const [all, setAll] = useState(false)
  useEffect(() => {
    void alarmHistory().then(setLog)
  }, [d])
  const native = Capacitor.isNativePlatform()
  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h2>Alarme et notifications</h2>
      {!native && <div className="muted">Diagnostic disponible dans l’appli Android.</div>}
      {d &&
        PROBLEMS.map((p) => {
          const ok = d[p.key] as boolean
          return (
            <div key={p.key} className="diag-row">
              <span className={`diag-dot ${ok ? 'ok' : 'ko'}`}>{ok ? '✓' : '✕'}</span>
              <span className="diag-txt">
                {p.label}
                {!ok && <small>{p.help}</small>}
              </span>
              {!ok && (
                <button className="btn sm" onClick={() => void fixSetting(p.setting)}>
                  Régler
                </button>
              )}
            </div>
          )
        })}
      {d && (
        <div className="muted" style={{ fontSize: 13.5 }}>
          {d.nextAlarm > 0
            ? `Alarme programmée dans le téléphone : ${new Date(d.nextAlarm).toLocaleString('fr-FR', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}`
            : 'Aucune alarme programmée dans le téléphone pour le moment.'}
        </div>
      )}
      {d && d.maker.toLowerCase() === 'samsung' && (
        <div className="muted" style={{ fontSize: 13 }}>
          Samsung : donne l’accès « Ne pas déranger » ci-dessus (c’est ce qui laisse sonner l’alarme en mode Sommeil), et vérifie Paramètres → Batterie → Limites d’utilisation en arrière-plan, et que Ali-Baby n’est pas dans « Applications en veille » ou « en veille prolongée ».
        </div>
      )}
      <div className="row" style={{ gap: 8 }}>
        <button
          className="btn"
          style={{ flex: 1 }}
          onClick={() => {
            void testAlarm(10)
            setMsg('Alarme d’essai dans 10 s : verrouille l’écran pour vérifier qu’elle sonne et s’affiche.')
          }}
        >
          Tester l’alarme
        </button>
        <button
          className="btn"
          style={{ flex: 1 }}
          onClick={() =>
            void testReminder(10).then((ok) =>
              setMsg(ok ? 'Rappel d’essai dans 10 s : il doit apparaître dans le panneau de notifications.' : 'Notifications refusées : appuie sur « Régler » ci-dessus.'),
            )
          }
        >
          Tester un rappel
        </button>
      </div>
      <button
        className="btn"
        onClick={() => {
          void testAlarm(60, true)
          setMsg('Vraie alarme simulée dans 1 min, par le même chemin que l’alarme du biberon : ferme l’appli, verrouille l’écran et attends.')
        }}
      >
        Simuler la vraie alarme (dans 1 min, appli fermée)
      </button>
      {msg && <div className="muted" style={{ fontSize: 13 }}>{msg}</div>}
      {native && (
        <div className="alog">
          <div className="row between">
            <b style={{ fontSize: 14 }}>Historique de l’alarme</b>
            <button className="btn ghost sm" onClick={() => void alarmHistory().then(setLog)}>Actualiser</button>
          </div>
          {log.length === 0 && <div className="muted" style={{ fontSize: 13 }}>Rien pour l’instant.</div>}
          {[...log].reverse().slice(0, all ? 60 : 12).map((e, i) => (
            <div key={i} className="alog-row">
              <span className="num">{new Date(e.t).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
              <span>{e.m}</span>
            </div>
          ))}
          {log.length > 12 && !all && <button className="btn ghost sm" onClick={() => setAll(true)}>Tout afficher</button>}
        </div>
      )}
    </div>
  )
}
