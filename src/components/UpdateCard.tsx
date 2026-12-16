import { useEffect, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { APP_VERSION, applyNow, checkUpdate, onUpdateState, updateState, UpdateState } from '../liveUpdate'

export function useUpdateState() {
  const [s, setS] = useState<UpdateState>(updateState())
  useEffect(() => onUpdateState(setS), [])
  return s
}

const label = (s: UpdateState): string => {
  switch (s.kind) {
    case 'checking':
      return 'Recherche d’une mise à jour…'
    case 'uptodate':
      return 'L’appli est à jour.'
    case 'downloading':
      return `Téléchargement de la version ${s.version}…`
    case 'ready':
      return `Version ${s.version} prête : elle s’appliquera dès que tu quitteras l’appli, ou tout de suite avec le bouton.`
    case 'native':
      return `La version ${s.version} touche à l’alarme ou aux notifications : elle demande d’installer le nouvel APK (par-dessus, sans perte de données).`
    case 'error':
      return `Vérification impossible pour le moment (${s.message}).`
    default:
      return ''
  }
}

/** Réglages : version et mise à jour automatique. */
export function UpdateCard() {
  const s = useUpdateState()
  const native = Capacitor.isNativePlatform()
  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h2>Version de l’appli</h2>
      <div>
        <b className="num">{APP_VERSION}</b> <span className="muted">· mises à jour automatiques depuis GitHub</span>
      </div>
      {native ? (
        <>
          {label(s) && <div className="muted" style={{ fontSize: 13.5 }}>{label(s)}</div>}
          <div className="row" style={{ gap: 8 }}>
            {s.kind === 'ready' ? (
              <button className="btn grow" onClick={applyNow}>
                Appliquer maintenant
              </button>
            ) : s.kind === 'native' ? (
              <a className="btn grow" href={s.apk} target="_blank" rel="noreferrer">
                Télécharger l’APK {s.version}
              </a>
            ) : (
              <button className="btn grow" disabled={s.kind === 'checking' || s.kind === 'downloading'} onClick={() => void checkUpdate(true)}>
                Vérifier maintenant
              </button>
            )}
            {s.kind === 'error' && s.apk && (
              <a className="btn grow" href={s.apk} target="_blank" rel="noreferrer">
                Installer l’APK
              </a>
            )}
          </div>
        </>
      ) : (
        <div className="muted" style={{ fontSize: 13.5 }}>Mises à jour automatiques dans l’appli Android.</div>
      )}
    </div>
  )
}

/** Bandeau discret quand un nouvel APK est nécessaire. */
export function UpdateBanner({ onOpen }: { onOpen: () => void }) {
  const s = useUpdateState()
  if (s.kind !== 'native') return null
  return (
    <button className="update-banner" onClick={onOpen}>
      Nouvelle version {s.version} à installer (alarme / notifications) — <b>voir</b>
    </button>
  )
}
