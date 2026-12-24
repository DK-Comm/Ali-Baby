// Remplissage automatique du tableur Google : l'appli envoie le journal complet au script
// Apps Script attaché au tableur (google-sheet/Code.gs), qui réécrit les onglets. Envoi idempotent.
import { growthTable, Measure } from './growth/model'
import { Diaper, diaperTable } from './diaper/model'
import { Feed, Settings } from './model'
import { CHECK_COLUMNS, journalTable, synthTable } from './rows'

export interface SheetStatus {
  at: string | null
  ok: boolean
  message: string
}

const HASH_KEY = 'alibaby.sheet.hash'
const STATUS_KEY = 'alibaby.sheet.status'
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

export const sheetStatus = (): SheetStatus => {
  try {
    return JSON.parse(localStorage.getItem(STATUS_KEY) ?? '') as SheetStatus
  } catch {
    return { at: null, ok: true, message: '' }
  }
}
export const onSheetStatus = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
const setStatus = (s: SheetStatus) => {
  localStorage.setItem(STATUS_KEY, JSON.stringify(s))
  listeners.forEach((l) => l())
}

const hash = (s: string): string => {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return String(h)
}

export const pushSheet = async (sorted: Feed[], settings: Settings, measures: Measure[], force = false, diapers: Diaper[] = []): Promise<void> => {
  if (!settings.sheetUrl) return
  const body = JSON.stringify({
    key: settings.sheetKey,
    resetAt: settings.resetAt || '',
    checkColumns: CHECK_COLUMNS,
    journal: journalTable(sorted, settings),
    synth: synthTable(sorted, settings),
    growth: growthTable(measures, settings.birthDate),
    diapers: diaperTable(diapers),
  })
  const h = hash(settings.sheetUrl + body)
  if (!force && localStorage.getItem(HASH_KEY) === h) return
  try {
    // text/plain : requête « simple », acceptée par Apps Script sans pré-vérification CORS.
    const r = await fetch(settings.sheetUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body, redirect: 'follow' })
    const j = await r.json()
    if (!j.ok) throw new Error(j.error ?? 'réponse inattendue du script')
    localStorage.setItem(HASH_KEY, h)
    setStatus({ at: new Date().toISOString(), ok: true, message: `${j.rows} lignes écrites${j.archived ? ` · ${j.archived} lignes d’archive conservées` : ''}` })
  } catch (e) {
    setStatus({ at: new Date().toISOString(), ok: false, message: (e as Error).message })
  }
}

/** Envoi différé de quelques secondes, pour regrouper les modifications rapprochées. */
export const schedulePushSheet = (sorted: Feed[], settings: Settings, measures: Measure[], diapers: Diaper[] = []) => {
  clearTimeout(timer)
  if (settings.sheetUrl) timer = setTimeout(() => void pushSheet(sorted, settings, measures, false, diapers), 4000)
}
