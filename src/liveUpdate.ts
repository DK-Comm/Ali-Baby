import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { CapacitorUpdater } from '@capgo/capacitor-updater'

// Mise à jour à chaud : la partie web de l'appli (écrans, calculs) est téléchargée depuis GitHub
// et appliquée quand l'appli passe en arrière-plan, sans réinstaller l'APK.
// Le code Android (alarme, notifications) demande toujours un nouvel APK : on le signale alors.

export const APP_VERSION: string = import.meta.env.VITE_APP_VERSION || 'dev'
const NATIVE: string = import.meta.env.VITE_NATIVE_HASH || ''
const MANIFEST = 'https://api.github.com/repos/DK-Comm/Ali-Baby/releases/tags/web-latest'
const CHECK_EVERY = 2 * 60 * 1000
const LAST_RUN = 'alibaby.lastVersion'
let startedAt = Date.now()
let pending = false

interface Manifest {
  version: string
  native: string
  zip: string
  sha256: string
  apk: string
}

export type UpdateState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'uptodate' }
  | { kind: 'downloading'; version: string }
  | { kind: 'ready'; version: string }
  | { kind: 'native'; version: string; apk: string }
  | { kind: 'error'; message: string; apk?: string }

let state: UpdateState = { kind: 'idle' }
let lastCheck = 0
let busy = false
const listeners = new Set<(s: UpdateState) => void>()
const emit = (s: UpdateState) => {
  state = s
  listeners.forEach((l) => l(s))
}
export const updateState = () => state
export const onUpdateState = (l: (s: UpdateState) => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

/** Numéro de build (dernier segment de 1.0.N), pour ne jamais revenir en arrière. */
const build = (v: string) => Number(v.split('.').pop()) || 0

export const checkUpdate = async (force = false): Promise<void> => {
  if (!Capacitor.isNativePlatform() || busy || !NATIVE) return
  if (!force && Date.now() - lastCheck < CHECK_EVERY) return
  busy = true
  lastCheck = Date.now()
  emit({ kind: 'checking' })
  let m: Manifest | null = null
  try {
    const r = await fetch(MANIFEST, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' })
    if (!r.ok) throw new Error(`GitHub ${r.status}`)
    m = JSON.parse(((await r.json()) as { body?: string }).body ?? '') as Manifest
    if (!m) throw new Error('fiche de version illisible')
    if (!m.version || build(m.version) <= build(APP_VERSION)) return emit({ kind: 'uptodate' })
    if (m.native !== NATIVE) return emit({ kind: 'native', version: m.version, apk: m.apk })
    const ver = m.version
    const have = (await CapacitorUpdater.list()).bundles.find((b) => b.version === ver && b.status !== 'error')
    let id = have?.id
    if (!id) {
      emit({ kind: 'downloading', version: m.version })
      id = (await CapacitorUpdater.download({ url: m.zip, version: m.version, checksum: m.sha256 })).id
    }
    await CapacitorUpdater.next({ id })
    emit({ kind: 'ready', version: m.version })
    pending = true
    if (idleEnough()) applyNow()
  } catch (e) {
    emit({ kind: 'error', message: e instanceof Error ? e.message : String(e), apk: m?.apk })
  } finally {
    busy = false
  }
}

/** Applique tout de suite la version téléchargée (recharge l'appli). */
export const applyNow = () => void CapacitorUpdater.reload().catch(() => {})

/**
 * Appliquer sans demander : seulement au moment où l'appli vient de s'ouvrir (ou de revenir au premier plan)
 * et que personne n'est en train d'écrire, pour ne jamais couper une saisie en cours.
 */
const idleEnough = () => {
  const el = document.activeElement
  const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')
  return !typing && Date.now() - startedAt < 20000
}

/** Version qui vient d'être appliquée (une seule fois après la mise à jour), pour l'annoncer. */
export const justUpdated = (): string | null => {
  const prev = localStorage.getItem(LAST_RUN)
  localStorage.setItem(LAST_RUN, APP_VERSION)
  return prev && prev !== APP_VERSION && APP_VERSION !== 'dev' ? APP_VERSION : null
}

/** À appeler une fois au démarrage : confirme que cette version tourne (sinon retour automatique à la précédente). */
export const startLiveUpdate = () => {
  if (!Capacitor.isNativePlatform()) return
  void CapacitorUpdater.notifyAppReady()
    .catch(() => {})
    .then(() => checkUpdate(true))
  void CapApp.addListener('resume', () => {
    startedAt = Date.now()
    if (pending) return applyNow()
    void checkUpdate()
  })
}
