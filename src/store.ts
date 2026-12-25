import { useSyncExternalStore } from 'react'
import { checkRepo, getJson, GhError, listData, Profile, putJson } from './github'
import { Measure } from './growth/model'
import type { Diaper } from './diaper/model'
import { DEFAULT_SETTINGS, Feed, mergeFeeds, monthKey, newId, Settings } from './model'

export interface SyncState {
  status: 'idle' | 'busy' | 'offline' | 'error'
  lastAt: string | null
  error: string | null
}

/** Une case du carnet de vaccination : la plus récente gagne, case par case, entre les deux téléphones. */
export interface CarnetCell {
  v: string
  at: string
  by: string
}

export interface State {
  profile: Profile | null
  settings: Settings
  feeds: Record<string, Feed>
  measures: Record<string, Measure> // silo Poids : mesures de croissance (fichier growth.json)
  carnet: Record<string, CarnetCell> // carnet de vaccination : une valeur par case (fichier carnet.json)
  diapers: Record<string, Diaper> // journal des couches (fichier diapers.json)
  dirty: string[] // fichiers à pousser : 'YYYY-MM.json' ou 'settings.json'
  shas: Record<string, string> // dernier sha vu par fichier distant
  reminders: number[] // rappels avant le prochain biberon, en minutes (0 = à l'heure) — propres à ce téléphone, donc à chaque parent
  alarmSound: boolean // alarme sonore (true) ou vibreur seul (false) — propre à ce téléphone
  alarmVolume: number // volume de l'alarme en %, de 10 à 100, relatif au volume « alarme » d'Android — propre à ce téléphone
  prepMin: number // temps de préparation : l'alarme sonne ce nombre de minutes avant le biberon — propre à ce téléphone
  homeHidden: string[] // cartes masquées sur l'accueil — propre à ce téléphone
  growthDockOpen: boolean // bandeau de saisie de l'onglet Poids
  statsOrder: string[] // ordre des cartes de l'onglet Stats — propre à ce téléphone
  listOpen: boolean // carte « Biberons du jour » dépliée — propre à ce téléphone
  upcomingOpen: boolean // carte « Biberons à venir » dépliée — propre à ce téléphone
  chartOpen: boolean // carte « Consommation du jour » dépliée — propre à ce téléphone
  alarmOpen: boolean // réglages d'alarme dépliés dans la carte Prochain biberon — propre à ce téléphone
  dockOpen: boolean // bandeau biberon déplié ou replié — propre à ce téléphone
  homeOrder: string[] // ordre des cartes de l'accueil — propre à ce téléphone
  navSlots: string[] // 4 raccourcis de la barre du bas (autour du cadran) — propre à ce téléphone
  theme: 'auto' | 'light' | 'dark' // propre à ce téléphone
  skin: string // thème de couleurs, propre à ce téléphone ('classique', 'sexe', 'rose'…)
  statsViews: Record<string, ChartView> // vue de chaque graphe de l'onglet Stats — propre à ce téléphone
  chartView: ChartView // vue du graphe « Consommation du jour » — propre à ce téléphone
  sync: SyncState
}

const KEY = 'alibaby.v1'

const cleanReminders = (list: number[]): number[] =>
  [...new Set(list.map((m) => Math.min(120, Math.max(0, Math.round(m / 5) * 5))))].sort((x, y) => y - x).slice(0, 6)

const load = (): State => {
  const base: State = {
    profile: null,
    settings: DEFAULT_SETTINGS,
    feeds: {},
    measures: {},
    carnet: {},
    diapers: {},
    dirty: [],
    shas: {},
    reminders: [15, 10, 5, 0],
    prepMin: 10,
    alarmSound: true,
    alarmVolume: 100,
    homeHidden: ['waste', 'weight'],
    growthDockOpen: true,
    statsOrder: [],
    dockOpen: false,
    alarmOpen: true,
    listOpen: true,
    upcomingOpen: true,
    chartOpen: true,
    homeOrder: [],
    navSlots: ['journal', 'stats', 'growth', 'guide'],
    theme: 'auto',
    skin: 'classique',
    chartView: 'frise',
    statsViews: {},
    sync: { status: 'idle', lastAt: null, error: null },
  }
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return base
    const s = JSON.parse(raw)
    // Nouvelle carte « Biberons à venir » : placée sous « Alarme et rappels » dans un ordre déjà personnalisé.
    if (Array.isArray(s.homeOrder) && s.homeOrder.length && !s.homeOrder.includes('upcoming')) {
      const at = s.homeOrder.indexOf('reminders')
      s.homeOrder.splice(at < 0 ? 1 : at + 1, 0, 'upcoming')
    }
    if (!Array.isArray(s.reminders)) s.reminders = typeof s.leadMin === 'number' ? cleanReminders([...base.reminders, s.leadMin]) : base.reminders
    // La fenêtre biberon (flottante) démarre toujours fermée.
    return { ...base, ...s, dockOpen: false, settings: { ...DEFAULT_SETTINGS, ...s.settings }, sync: { ...base.sync, lastAt: s.sync?.lastAt ?? null } }
  } catch {
    return base
  }
}

/** Dernière pesée connue (onglet Poids), ou null. */
const latestWeight = (measures: Record<string, Measure>): number | null => {
  let best: Measure | null = null
  for (const m of Object.values(measures)) if (!m.deleted && m.weightG && (!best || m.date > best.date)) best = m
  return best?.weightG ?? null
}

/** La dose « selon le poids » suit toujours la dernière pesée, d'où qu'elle vienne (saisie, suppression, synchro). */
// Le poids des réglages est DÉRIVÉ de la dernière pesée, recalculé sur chaque téléphone :
// il ne doit ni dater les réglages ni les marquer à envoyer. Sinon un téléphone fraîchement installé
// (réglages par défaut) recevait d'abord les pesées, datait ses réglages vides de « maintenant »
// et écrasait les vrais réglages partagés (clé du tableur, date de réinitialisation, intervalle…).
const withWeight = (st: State): State => {
  const w = latestWeight(st.measures)
  if (w == null || w === st.settings.weightG) return st
  return { ...st, settings: { ...st.settings, weightG: w } }
}

let state = withWeight(load())

const darkMq = matchMedia('(prefers-color-scheme: dark)')
const applyTheme = () => {
  const root = document.documentElement
  if (state.theme === 'auto') delete root.dataset.theme
  else root.dataset.theme = state.theme
  const skin = state.skin === 'sexe' ? (state.settings.sex === 'M' ? 'bleu' : state.settings.sex === 'F' ? 'rose' : 'classique') : state.skin || 'classique'
  if (skin === 'classique') delete root.dataset.skin
  else root.dataset.skin = skin
  root.dataset.dark = state.theme === 'dark' || (state.theme === 'auto' && darkMq.matches) ? '1' : '0'
}
applyTheme()
darkMq.addEventListener?.('change', () => applyTheme())
const listeners = new Set<() => void>()

const set = (patch: Partial<State>) => {
  state = { ...state, ...patch }
  if (patch.measures || patch.settings) state = withWeight(state)
  if (patch.settings && state.skin === 'sexe') applyTheme()
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    /* quota */
  }
  listeners.forEach((l) => l())
}

export const getState = () => state
export const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export const useStore = (): State => useSyncExternalStore(subscribe, getState)

const markDirty = (file: string) => (state.dirty.includes(file) ? state.dirty : [...state.dirty, file])
const fileOf = (f: Feed) => `${monthKey(f.ts)}.json`

// ---------- Actions ----------

export const login = async (p: Profile): Promise<void> => {
  if (p.token) await checkRepo(p)
  set({ profile: p, shas: {} })
  await syncNow()
}

/**
 * Relie ce téléphone au dépôt GitHub privé (ou change de dépôt / de jeton) depuis les Réglages.
 * Tout ce qui est déjà sur le téléphone est marqué « à envoyer » pour rejoindre le dépôt.
 */
export const connectGithub = async (owner: string, repo: string, token: string): Promise<void> => {
  const p: Profile = { name: state.profile?.name ?? '', owner, repo, token }
  await checkRepo(p)
  const files = new Set<string>([...state.dirty, 'settings.json', ...Object.values(state.feeds).map(fileOf)])
  if (Object.keys(state.measures).length) files.add('growth.json')
  if (Object.keys(state.carnet).length) files.add(CARNET_FILE)
  if (Object.keys(state.diapers ?? {}).length) files.add(DIAPER_FILE)
  set({ profile: p, shas: {}, dirty: [...files] })
  await syncNow()
}

/** Repasse en mode local : les données restent sur le téléphone, plus rien n'est envoyé. */
export const disconnectGithub = () => {
  if (!state.profile) return
  set({ profile: { ...state.profile, owner: '', repo: '', token: '' }, shas: {}, sync: { status: 'idle', lastAt: null, error: null } })
}

/** Remplace la liste des rappels (minutes avant le biberon, pas de 5, 6 au plus). Mémorisée sur ce téléphone. */
export const setReminders = (list: number[]) => set({ reminders: cleanReminders(list) })

export const setAlarmSound = (on: boolean) => set({ alarmSound: on })
export const setAlarmVolume = (v: number) => set({ alarmVolume: Math.min(100, Math.max(10, Math.round(v / 10) * 10)) })
export const setPrepMin = (m: number) => set({ prepMin: Math.min(60, Math.max(0, Math.round(m / 5) * 5)) })
export const setHomeHidden = (ids: string[]) => set({ homeHidden: [...new Set(ids)] })
export const setGrowthDockOpen = (open: boolean) => set({ growthDockOpen: open })
export const setStatsOrder = (order: string[]) => set({ statsOrder: order })
export const setDockOpen = (open: boolean) => set({ dockOpen: open })
export const setAlarmOpen = (open: boolean) => set({ alarmOpen: open })
export const setListOpen = (open: boolean) => set({ listOpen: open })
export const setUpcomingOpen = (open: boolean) => set({ upcomingOpen: open })
export const setChartOpen = (open: boolean) => set({ chartOpen: open })
export const setHomeOrder = (order: string[]) => set({ homeOrder: order })
export const setNavSlots = (slots: string[]) => set({ navSlots: slots.slice(0, 4) })

/** Bascule clair / sombre à partir du thème réellement affiché. */
export const setChartView = (v: ChartView) => set({ chartView: v })
export const setStatsView = (id: string, v: ChartView) => set({ statsViews: { ...getState().statsViews, [id]: v } })
export type ChartView = 'cols' | 'frise' | 'axe'

export const toggleTheme = () => {
  const dark = state.theme === 'dark' || (state.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
  set({ theme: dark ? 'light' : 'dark' })
  applyTheme()
}

export const setSkin = (skin: string) => {
  set({ skin })
  applyTheme()
}

export const logout = () => set({ profile: null })

export const blankFeed = (at: Date): Feed => ({
  id: newId(),
  ts: at.toISOString(),
  author: state.profile?.name ?? '',
  breastMin: 0,
  bottleMl: 0,
  preparedMl: null,
  stool: false,
  urine: false,
  vitD: false,
  navel: false,
  tempC: null,
  notes: '',
  updatedAt: at.toISOString(),
})

export const saveFeed = (f: Feed) => {
  const prev = state.feeds[f.id]
  const next: Feed = { ...f, author: f.author || prev?.author || state.profile?.name || '', updatedAt: new Date().toISOString() }
  let dirty = markDirty(fileOf(next))
  if (prev && fileOf(prev) !== fileOf(next) && !dirty.includes(fileOf(prev))) dirty = [...dirty, fileOf(prev)]
  set({ feeds: { ...state.feeds, [next.id]: next }, dirty })
  void syncNow()
}

export const deleteFeed = (id: string) => {
  const f = state.feeds[id]
  if (f) saveFeed({ ...f, deleted: true })
}

export const saveSettings = (patch: Partial<Settings>) => {
  set({
    settings: { ...state.settings, ...patch, updatedAt: new Date().toISOString() },
    dirty: markDirty('settings.json'),
  })
  void syncNow()
}

/**
 * Réinitialisation : efface tous les biberons et toutes les mesures, sur ce téléphone et (via la synchro)
 * sur l'autre. Les réglages sont conservés. Le tableur Google garde l'historique : la date de
 * réinitialisation lui est transmise et il fige les lignes déjà écrites.
 */
export const resetData = () => {
  const now = new Date().toISOString()
  const feeds: Record<string, Feed> = {}
  for (const f of Object.values(state.feeds)) feeds[f.id] = { ...f, deleted: true, updatedAt: now }
  const measures: Record<string, Measure> = {}
  for (const m of Object.values(state.measures)) measures[m.id] = { ...m, deleted: true, updatedAt: now }
  const diapers: Record<string, Diaper> = {}
  for (const d of Object.values(state.diapers ?? {})) diapers[d.id] = { ...d, deleted: true, updatedAt: now }
  const files = new Set([...state.dirty, 'settings.json', 'growth.json', ...(Object.keys(state.diapers ?? {}).length ? ['diapers.json'] : []), ...Object.values(state.feeds).map(fileOf)])
  set({ feeds, measures, diapers, settings: { ...state.settings, resetAt: now, weightG: null, updatedAt: now }, dirty: [...files] })
  void syncNow()
}

// ---------- Silo Poids ----------

const GROWTH_FILE = 'growth.json'

export const saveMeasure = (m: Measure) => {
  const next: Measure = { ...m, author: m.author || state.profile?.name || '', updatedAt: new Date().toISOString() }
  set({ measures: { ...state.measures, [next.id]: next }, dirty: markDirty(GROWTH_FILE) })
  // Le dernier poids alimente la dose « selon le poids » des biberons.
  void syncNow()
}

export const deleteMeasure = (id: string) => {
  const m = state.measures[id]
  if (m) saveMeasure({ ...m, deleted: true })
}

// ---------- Journal des couches ----------

const DIAPER_FILE = 'diapers.json'

export const saveDiaper = (d: Diaper) => {
  const prev = state.diapers?.[d.id]
  const next: Diaper = { ...d, author: d.author || prev?.author || state.profile?.name || '', updatedAt: new Date().toISOString() }
  set({ diapers: { ...(state.diapers ?? {}), [next.id]: next }, dirty: markDirty(DIAPER_FILE) })
  void syncNow()
}
export const newDiaper = (pee: boolean, poo: boolean, at = new Date()): Diaper => ({
  id: newId(),
  ts: at.toISOString(),
  pee,
  poo,
  author: state.profile?.name ?? '',
  updatedAt: at.toISOString(),
})
export const deleteDiaper = (id: string) => {
  const d = state.diapers?.[id]
  if (d) saveDiaper({ ...d, deleted: true })
}

// ---------- Carnet de vaccination ----------

const CARNET_FILE = 'carnet.json'

/** Écrit une ou plusieurs cases du carnet ('' efface la case). */
export const setCarnet = (cells: Record<string, string>) => {
  const at = new Date().toISOString()
  const by = state.profile?.name ?? ''
  const next = { ...state.carnet }
  for (const [k, v] of Object.entries(cells)) next[k] = { v, at, by }
  set({ carnet: next, dirty: markDirty(CARNET_FILE) })
  void syncNow()
}

/** Fusion case par case : la valeur la plus récente gagne. */
export const mergeCarnet = (mine: Record<string, CarnetCell>, theirs: Record<string, CarnetCell>) => {
  const merged = { ...mine }
  let changed = false
  for (const [k, c] of Object.entries(theirs)) {
    if (!merged[k] || c.at > merged[k].at) {
      merged[k] = c
      changed = true
    }
  }
  return { merged, changed }
}

// ---------- Synchronisation ----------

let running: Promise<void> | null = null
let again = false

export const syncNow = (): Promise<void> => {
  if (!state.profile?.token) return Promise.resolve()
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    do {
      again = false
      await syncOnce()
    } while (again)
  })().finally(() => {
    running = null
  })
  return running
}

const feedsOfFile = (file: string): Feed[] =>
  Object.values(state.feeds)
    .filter((f) => fileOf(f) === file)
    .sort((a, b) => a.ts.localeCompare(b.ts) || a.id.localeCompare(b.id))

const syncFile = async (p: Profile, file: string, attempt = 0): Promise<void> => {
  const remote = await getJson<Feed[] | Settings>(p, file)
  let sha = remote?.sha
  if (file === CARNET_FILE) {
    const theirs = (remote?.data as unknown as Record<string, CarnetCell> | undefined) ?? {}
    const { merged, changed } = mergeCarnet(state.carnet, theirs)
    if (changed) set({ carnet: merged })
    const sent = JSON.stringify(state.carnet)
    const differs = Object.keys(state.carnet).length !== Object.keys(theirs).length || Object.entries(state.carnet).some(([k, c]) => theirs[k]?.at !== c.at)
    if (differs && Object.keys(state.carnet).length) sha = await putOrRetry(p, file, state.carnet, sha, attempt)
    if (JSON.stringify(state.carnet) === sent) set({ dirty: state.dirty.filter((d) => d !== file) })
  } else if (file === DIAPER_FILE) {
    const remoteList = (remote?.data as unknown as Diaper[] | undefined) ?? []
    const merged = { ...(state.diapers ?? {}) }
    for (const d of remoteList) if (!merged[d.id] || d.updatedAt > merged[d.id].updatedAt) merged[d.id] = d
    set({ diapers: merged })
    const order = () => Object.values(state.diapers ?? {}).sort((a, b) => a.ts.localeCompare(b.ts) || a.id.localeCompare(b.id))
    const mine = order()
    const sent = JSON.stringify(mine)
    const remoteById = new Map(remoteList.map((d) => [d.id, d.updatedAt]))
    if (mine.length > 0 && (mine.length !== remoteList.length || mine.some((d) => remoteById.get(d.id) !== d.updatedAt)))
      sha = await putOrRetry(p, file, mine, sha, attempt)
    if (JSON.stringify(order()) === sent) set({ dirty: state.dirty.filter((x) => x !== file) })
  } else if (file === GROWTH_FILE) {
    const remoteList = (remote?.data as unknown as Measure[] | undefined) ?? []
    const merged = { ...state.measures }
    for (const m of remoteList) if (!merged[m.id] || m.updatedAt > merged[m.id].updatedAt) merged[m.id] = m
    set({ measures: merged })
    const mine = Object.values(state.measures).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    const sent = JSON.stringify(mine)
    const remoteById = new Map(remoteList.map((m) => [m.id, m.updatedAt]))
    if (mine.length > 0 && (mine.length !== remoteList.length || mine.some((m) => remoteById.get(m.id) !== m.updatedAt)))
      sha = await putOrRetry(p, file, mine, sha, attempt)
    if (JSON.stringify(Object.values(state.measures).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) === sent)
      set({ dirty: state.dirty.filter((d) => d !== file) })
  } else if (file === 'settings.json') {
    const r = remote?.data as Settings | undefined
    if (r && r.updatedAt > state.settings.updatedAt) set({ settings: { ...DEFAULT_SETTINGS, ...r } })
    const sent = state.settings
    if (!r || sent.updatedAt > r.updatedAt) sha = await putOrRetry(p, file, sent, sha, attempt)
    if (state.settings.updatedAt === sent.updatedAt) set({ dirty: state.dirty.filter((d) => d !== file) })
  } else {
    const remoteFeeds = (remote?.data as Feed[] | undefined) ?? []
    const { merged, changed } = mergeFeeds(state.feeds, remoteFeeds)
    if (changed) set({ feeds: merged })
    const mine = feedsOfFile(file)
    const sent = JSON.stringify(mine)
    const remoteById = new Map(remoteFeeds.map((f) => [f.id, f.updatedAt]))
    const differs =
      mine.length !== remoteFeeds.length || mine.some((f) => remoteById.get(f.id) !== f.updatedAt)
    if (differs && mine.length > 0) sha = await putOrRetry(p, file, mine, sha, attempt)
    if (JSON.stringify(feedsOfFile(file)) === sent) set({ dirty: state.dirty.filter((d) => d !== file) })
  }
  if (sha) set({ shas: { ...state.shas, [file]: sha } })
}

const putOrRetry = async (
  p: Profile,
  file: string,
  data: unknown,
  sha: string | undefined,
  attempt: number,
): Promise<string | undefined> => {
  try {
    return await putJson(p, file, data, sha)
  } catch (e) {
    // Écriture concurrente (l'autre téléphone) : on relit, on refusionne, on réessaie.
    if (e instanceof GhError && (e.status === 409 || e.status === 422) && attempt < 3) {
      await syncFile(p, file, attempt + 1)
      return state.shas[file]
    }
    throw e
  }
}

const syncOnce = async (): Promise<void> => {
  const p = state.profile
  if (!p) return
  set({ sync: { ...state.sync, status: 'busy', error: null } })
  try {
    const remote = await listData(p)
    const todo = new Set<string>(state.dirty)
    for (const [name, sha] of Object.entries(remote)) if (state.shas[name] !== sha) todo.add(name)
    for (const file of todo) await syncFile(p, file)
    set({ sync: { status: 'idle', lastAt: new Date().toISOString(), error: null } })
  } catch (e) {
    const offline = !(e instanceof GhError)
    set({
      sync: {
        ...state.sync,
        status: offline ? 'offline' : 'error',
        error: offline ? 'Hors ligne — les saisies seront envoyées au retour du réseau.' : (e as Error).message,
      },
    })
  }
}
