// Modèle de données et calculs purs (aucune dépendance navigateur).

export type Side = 'L' | 'R'

/** Un biberon d'une session : quantité préparée au départ, quantité réellement bue (null = pas encore notée). */
export interface Bottle {
  preparedMl: number
  drunkMl: number | null
  ts?: string // heure d'ajout (compléments)
}

export interface Feed {
  id: string
  ts: string // ISO — début du biberon / de la tétée
  author: string
  breastMin: number // total des deux seins, en minutes (dérivé de breastL + breastR)
  breastL?: number // sein gauche, secondes cumulées
  breastR?: number // sein droit, secondes cumulées
  breastSide?: Side | null // sein dont le chrono tourne
  breastStart?: string | null // heure de début du chrono en cours
  breastEnd?: string | null // heure d'arrêt du dernier chrono de sein
  endedAt?: string | null // fin de la session (bouton Terminer)
  bottles?: Bottle[] // biberon principal + compléments éventuels de la même session
  bottleMl: number // total bu sur la session (dérivé de bottles)
  preparedMl: number | null // total préparé sur la session (dérivé de bottles)
  stool: boolean
  urine: boolean
  vitD: boolean
  navel: boolean
  tempC: number | null
  notes: string
  updatedAt: string
  deleted?: boolean
  latch?: Latch | null // échelle LATCH de la tétée (facultative)
  stoolInfo?: StoolInfo | null // détail de la selle (appui long sur « Selle »)
  urineInfo?: UrineInfo | null // détail de l'urine (appui long sur « Urine »)
}

export interface StoolInfo { color?: string | null; texture?: string | null; size?: string | null }
export interface UrineInfo { color?: string | null; size?: string | null }

/** Échelle LATCH (Jensen 1994) : 5 critères notés 0, 1 ou 2. */
export interface Latch {
  l: number
  a: number
  t: number
  c: number
  h: number
}
export const latchScore = (x: Latch) => x.l + x.a + x.t + x.c + x.h

export interface DoseStep {
  fromDay: number
  ml: number
}

/** Temps de chauffe de votre chauffe-biberon pour une quantité donnée. */
export interface WarmStep {
  ml: number
  sec: number
}

export interface Settings {
  babyName: string
  birthDate: string // YYYY-MM-DD, '' si non renseignée
  birthTime: string // HH:MM, '' si non renseignée
  sex: '' | 'M' | 'F' // sert aux courbes de croissance OMS, distinctes pour filles et garçons
  intervalMin: number
  doseMode: 'age' | 'poids'
  weightG: number | null
  doseTable: DoseStep[]
  sheetUrl: string // URL du script Apps Script du tableur Google ('' = désactivé)
  sheetKey: string // clé partagée avec le script
  warmTable: WarmStep[] // temps du chauffe-biberon par quantité (données constructeur, modifiables)
  resetAt: string // date de la dernière réinitialisation ('' si aucune) : le tableur fige ce qui précède
  duty: Duty // qui donne les prochains biberons (partagé entre les téléphones)
  updatedAt: string
}

/**
 * Qui donne les prochains biberons. `who[i]` = prénom pour le i-ème biberon à venir ('' = les deux téléphones sonnent),
 * compté à partir du biberon enregistré à `base` (ts). Chaque biberon enregistré depuis décale la liste d'un rang.
 */
export interface Duty {
  base: string
  who: string[]
}

// Chauffe-biberon : données constructeur fournies (60 ml 2'50", 120 ml 4'00", 180 ml 4'50", 240 ml 5'30").
export const DEFAULT_WARM_TABLE: WarmStep[] = [
  { ml: 60, sec: 170 },
  { ml: 120, sec: 240 },
  { ml: 180, sec: 290 },
  { ml: 240, sec: 330 },
]

/**
 * Temps de chauffe estimé (secondes, arrondi à 5 s) pour `ml` millilitres.
 * Courbe en racine carrée ajustée sur le tableau (t = a + b·√V, moindres carrés), puis corrigée pour passer
 * exactement par chaque valeur du tableau : une valeur réglée à la main prévaut toujours.
 */
export const warmSec = (ml: number, table: WarmStep[]): number | null => {
  const pts = table.filter((p) => p.ml > 0 && p.sec > 0).sort((x, y) => x.ml - y.ml)
  if (ml <= 0 || !pts.length) return null
  let a = 0
  let b = pts[0].sec / Math.sqrt(pts[0].ml)
  if (pts.length >= 2) {
    const xs = pts.map((p) => Math.sqrt(p.ml))
    const mx = xs.reduce((s, x) => s + x, 0) / xs.length
    const my = pts.reduce((s, p) => s + p.sec, 0) / pts.length
    const sxx = xs.reduce((s, x) => s + (x - mx) ** 2, 0)
    if (sxx > 0) {
      b = xs.reduce((s, x, i) => s + (x - mx) * (pts[i].sec - my), 0) / sxx
      a = my - b * mx
    }
  }
  const curve = (v: number) => a + b * Math.sqrt(v)
  const res = pts.map((p) => p.sec - curve(p.ml))
  let r: number
  if (ml <= pts[0].ml) r = res[0]
  else if (ml >= pts[pts.length - 1].ml) r = res[res.length - 1]
  else {
    const i = pts.findIndex((p) => p.ml >= ml)
    const t = (ml - pts[i - 1].ml) / (pts[i].ml - pts[i - 1].ml)
    r = res[i - 1] + t * (res[i] - res[i - 1])
  }
  return Math.max(5, Math.round((curve(ml) + r) / 5) * 5)
}

// Repères indicatifs (lait infantile, par 24 h) — à valider avec le pédiatre, modifiables dans Réglages.
export const DEFAULT_DOSE_TABLE: DoseStep[] = [
  { fromDay: 0, ml: 60 },
  { fromDay: 1, ml: 120 },
  { fromDay: 2, ml: 180 },
  { fromDay: 3, ml: 240 },
  { fromDay: 4, ml: 300 },
  { fromDay: 5, ml: 360 },
  { fromDay: 6, ml: 420 },
  { fromDay: 7, ml: 540 },
  { fromDay: 30, ml: 720 },
  { fromDay: 60, ml: 750 },
  { fromDay: 90, ml: 900 },
  { fromDay: 120, ml: 840 },
  { fromDay: 150, ml: 960 },
]

export const DEFAULT_SETTINGS: Settings = {
  babyName: '',
  birthDate: '',
  birthTime: '',
  sex: '',
  intervalMin: 180,
  doseMode: 'age',
  weightG: null,
  doseTable: DEFAULT_DOSE_TABLE,
  warmTable: DEFAULT_WARM_TABLE,
  sheetUrl: '',
  sheetKey: '',
  resetAt: '',
  duty: { base: '', who: [] },
  updatedAt: '1970-01-01T00:00:00.000Z',
}

const pad = (n: number) => String(n).padStart(2, '0')

export const dayKey = (d: Date | string): string => {
  const x = typeof d === 'string' ? new Date(d) : d
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`
}
export const monthKey = (d: Date | string): string => dayKey(d).slice(0, 7)
export const hhmm = (d: Date | string): string => {
  const x = typeof d === 'string' ? new Date(d) : d
  return `${pad(x.getHours())}:${pad(x.getMinutes())}`
}
export const fmtDuration = (min: number): string => {
  const m = Math.max(0, Math.round(min))
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${pad(m % 60)}`
}
export const dayStart = (key: string): Date => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const addDays = (key: string, n: number): string => {
  const d = dayStart(key)
  d.setDate(d.getDate() + n)
  return dayKey(d)
}

export const ageDays = (birthDate: string, at: Date): number | null => {
  if (!birthDate) return null
  const diff = dayStart(dayKey(at)).getTime() - dayStart(birthDate).getTime()
  return Math.round(diff / 86400000)
}

export const fmtAge = (days: number | null): string => {
  if (days == null || days < 0) return ''
  if (days < 31) return `${days} j`
  const months = Math.floor(days / 30.44)
  const rest = Math.round(days - months * 30.44)
  return rest > 0 ? `${months} mois ${rest} j` : `${months} mois`
}

/**
 * Âge exact : années, mois, semaines, jours, puis heures et minutes si l'heure de naissance est connue.
 * Les unités nulles sont omises : « 1 an, 1 semaine, 3 jours, 5 h et 35 min ».
 */
export const fmtAgeExact = (birthDate: string, birthTime: string, at: Date): string => {
  if (!birthDate) return ''
  const [y, m, d] = birthDate.split('-').map(Number)
  const timed = /^\d\d:\d\d$/.test(birthTime)
  const [hh, mm] = timed ? birthTime.split(':').map(Number) : [0, 0]
  const birth = new Date(y, m - 1, d, hh, mm)
  if (isNaN(birth.getTime()) || at < birth) return ''
  // Années et mois en calendaire (le 31 d'un mois court retombe sur le dernier jour du mois).
  const plus = (months: number) => {
    const t = new Date(y, m - 1 + months, 1, hh, mm)
    t.setDate(Math.min(d, new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate()))
    return t
  }
  let months = (at.getFullYear() - y) * 12 + at.getMonth() - (m - 1)
  if (plus(months) > at) months--
  const anchor = plus(months)
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  let days: number
  let mins = 0
  if (timed) {
    days = Math.round((startOf(at) - startOf(anchor)) / 86400000)
    const sameClock = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + days, hh, mm)
    if (sameClock > at) days--
    mins = Math.floor((at.getTime() - new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + days, hh, mm).getTime()) / 60000)
  } else days = Math.round((startOf(at) - startOf(anchor)) / 86400000)
  const pl = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`
  const parts = [
    Math.floor(months / 12) && pl(Math.floor(months / 12), 'an', 'ans'),
    months % 12 && `${months % 12} mois`,
    Math.floor(days / 7) && pl(Math.floor(days / 7), 'semaine', 'semaines'),
    days % 7 && pl(days % 7, 'jour', 'jours'),
    timed && Math.floor(mins / 60) && `${Math.floor(mins / 60)} h`,
    timed && mins % 60 && `${mins % 60} min`,
  ].filter(Boolean) as string[]
  if (!parts.length) return timed ? 'né à l’instant' : 'né aujourd’hui'
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} et ${parts[parts.length - 1]}` : parts[0]
}

/** Dose quotidienne recommandée (ml / 24 h) à une date donnée, ou null si non calculable. */
export const recommendedMl = (s: Settings, at: Date): number | null => {
  if (s.doseMode === 'poids') {
    // Règle d'Appert : poids (g) / 10 + 250 ml
    return s.weightG ? Math.round((s.weightG / 10 + 250) / 10) * 10 : null
  }
  const age = ageDays(s.birthDate, at)
  if (age == null || age < 0) return null
  const steps = [...s.doseTable].sort((a, b) => a.fromDay - b.fromDay)
  let ml: number | null = null
  for (const st of steps) if (st.fromDay <= age) ml = st.ml
  return ml
}

/** Quantité proposée par défaut pour un complément. */
export const EXTRA_ML = 30

export const bottlesOf = (f: Feed): Bottle[] =>
  f.bottles ??
  (f.bottleMl > 0 || f.preparedMl ? [{ preparedMl: f.preparedMl ?? f.bottleMl, drunkMl: f.bottleMl }] : [])

/** Session en cours : au moins un biberon dont la quantité bue n'est pas encore notée. */
export const isOpen = (f: Feed): boolean => bottlesOf(f).some((b) => b.drunkMl == null)

/** Session active : un biberon reste à noter, ou un chrono de sein tourne. */
export const isActive = (f: Feed): boolean => isOpen(f) || !!f.breastStart

/** Secondes par sein à l'instant `at`, chrono en cours compris. */
export const breastSecs = (f: Feed, at: Date): { L: number; R: number } => {
  const base = { L: f.breastL ?? (f.breastR == null ? f.breastMin * 60 : 0), R: f.breastR ?? 0 }
  if (f.breastStart && f.breastSide)
    base[f.breastSide] += Math.max(0, Math.round((at.getTime() - new Date(f.breastStart).getTime()) / 1000))
  return base
}

/** Fixe les secondes de chaque sein et recalcule le total en minutes. */
export const withBreast = (f: Feed, L: number, R: number): Feed => ({
  ...f,
  breastL: L,
  breastR: R,
  breastMin: L + R > 0 ? Math.max(1, Math.round((L + R) / 60)) : 0,
})

/** Arrête le chrono en cours et verse la durée écoulée sur le bon sein. */
export const stopBreast = (f: Feed, at: Date): Feed => {
  if (!f.breastStart) return f
  const t = breastSecs(f, at)
  return { ...withBreast(f, t.L, t.R), breastSide: null, breastStart: null, breastEnd: at.toISOString() }
}

/** Fin de la dernière tétée d'une session (heure d'arrêt, sinon début + durée). */
export const breastEndOf = (f: Feed): Date | null => {
  if (!f.breastMin && !f.breastL && !f.breastR) return null
  if (f.breastEnd) return new Date(f.breastEnd)
  const s = breastSecs(f, new Date(f.ts))
  return new Date(new Date(f.ts).getTime() + (s.L + s.R) * 1000)
}

/**
 * Dernière prise pour le chrono « depuis » : le début du dernier biberon, ou la fin de la dernière tétée
 * si elle est plus récente. Tétée en cours : null + running.
 */
/** Dernier repas (biberon et/ou tétée) : heure de début, heure de fin (null tant qu'il est en cours ou inconnue). */
export const lastMeal = (sorted: Feed[]): { start: Date; end: Date | null; running: boolean; kind: 'biberon' | 'tétée' | 'biberon + sein' } | null => {
  for (let i = sorted.length - 1; i >= 0; i--) {
    const f = sorted[i]
    const bib = bottlesOf(f).some((b) => b.preparedMl > 0)
    const sein = !!f.breastStart || f.breastMin > 0 || !!f.breastL || !!f.breastR
    if (!bib && !sein) continue
    const running = !!f.breastStart || isOpen(f)
    const ends = [f.endedAt, f.breastEnd].filter(Boolean).map((x) => new Date(x as string).getTime())
    if (!ends.length && sein && !bib) { const e = breastEndOf(f); if (e) ends.push(e.getTime()) }
    const end = running || !ends.length ? null : new Date(Math.max(...ends))
    return { start: new Date(f.ts), end, running, kind: bib && sein ? 'biberon + sein' : bib ? 'biberon' : 'tétée' }
  }
  return null
}

export const lastIntake = (sorted: Feed[]): { at: Date; kind: 'biberon' | 'tétée' } | { running: true } | null => {
  let best: { at: Date; kind: 'biberon' | 'tétée' } | null = null
  for (const f of sorted) {
    if (f.breastStart) return { running: true }
    if (bottlesOf(f).some((b) => b.preparedMl > 0)) {
      const at = new Date(f.ts)
      if (!best || at >= best.at) best = { at, kind: 'biberon' }
    }
    const e = breastEndOf(f)
    if (e && (!best || e > best.at)) best = { at: e, kind: 'tétée' }
  }
  return best
}

/** Appui sur le bouton d'un sein : démarre ce côté (en arrêtant l'autre), ou l'arrête s'il tournait. */
export const tapBreast = (f: Feed, side: Side, at: Date): Feed => {
  const wasRunning = f.breastStart ? f.breastSide : null
  const stopped = stopBreast(f, at)
  return wasRunning === side ? stopped : { ...stopped, breastSide: side, breastStart: at.toISOString() }
}

export const fmtClock = (sec: number): string =>
  `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`

/** Durée de tétée : 12'30" (minutes ' secondes "). */
export const fmtDur = (sec: number): string => {
  const s = Math.max(0, Math.round(sec))
  const ms = `${String(s % 60).padStart(2, '0')}"`
  return s >= 3600 ? `${Math.floor(s / 3600)}ʰ${String(Math.floor(s / 60) % 60).padStart(2, '0')}'${ms}` : `${Math.floor(s / 60)}'${ms}`
}

/** Volume : 590 ml, ou en litres à partir de 1000 ml (1,25 L). Renvoie [nombre, unité]. */
export const mlParts = (ml: number): [string, string] => {
  const v = Math.round(ml)
  if (Math.abs(v) < 1000) return [String(v), 'ml']
  const l = (v / 1000).toFixed(2).replace(/\.?0+$/, '').replace('.', ',')
  return [l, 'L']
}
export const fmtMl = (ml: number): string => mlParts(ml).join(' ')

/** Durée en minutes : 26' ou, à partir d'une heure, 1ʰ05'. */
export const fmtMin = (min: number): string => {
  const m = Math.max(0, Math.round(min))
  return m >= 60 ? `${Math.floor(m / 60)}ʰ${String(m % 60).padStart(2, '0')}'` : `${m}'`
}

/** Recalcule les totaux de la session à partir de ses biberons. */
export const withBottles = (f: Feed, bottles: Bottle[]): Feed => ({
  ...f,
  bottles,
  bottleMl: bottles.reduce((a, b) => a + (b.drunkMl ?? 0), 0),
  preparedMl: bottles.length ? bottles.reduce((a, b) => a + b.preparedMl, 0) : null,
})

export const liveFeeds = (feeds: Record<string, Feed>): Feed[] =>
  Object.values(feeds)
    .filter((f) => !f.deleted)
    .sort((a, b) => a.ts.localeCompare(b.ts))

export interface Row extends Feed {
  no: number
  lapsMin: number | null // temps réel écoulé depuis le biberon précédent
  cumulMl: number // cumul de la journée
  nextAt: Date // heure + intervalle
}

/** Lignes d'une journée avec N°, laps et cumul. `sorted` = tous les biberons triés par heure. */
export const rowsForDay = (sorted: Feed[], key: string, intervalMin: number): Row[] => {
  const out: Row[] = []
  let cumul = 0
  let no = 0
  sorted.forEach((f, i) => {
    if (dayKey(f.ts) !== key) return
    const prev = sorted[i - 1]
    cumul += f.bottleMl
    no += 1
    const t = new Date(f.ts).getTime()
    out.push({
      ...f,
      no,
      lapsMin: prev ? Math.round((t - new Date(prev.ts).getTime()) / 60000) : null,
      cumulMl: cumul,
      nextAt: new Date(t + intervalMin * 60000),
    })
  })
  return out
}

export const dayTotals = (sorted: Feed[]): Map<string, { ml: number; count: number; breastMin: number }> => {
  const m = new Map<string, { ml: number; count: number; breastMin: number }>()
  for (const f of sorted) {
    const k = dayKey(f.ts)
    const e = m.get(k) ?? { ml: 0, count: 0, breastMin: 0 }
    e.ml += f.bottleMl
    e.breastMin += f.breastMin
    e.count += 1
    m.set(k, e)
  }
  return m
}

export const nextFeedAt = (sorted: Feed[], intervalMin: number): Date | null => {
  const last = sorted[sorted.length - 1]
  return last ? new Date(new Date(last.ts).getTime() + intervalMin * 60000) : null
}

const roundUp5 = (n: number) => Math.ceil(n / 5) * 5

export interface Prediction {
  prepareMl: number // quantité conseillée à préparer
  expectedMl: number // quantité probablement bue
  basis: 'historique' | 'dose' | 'aucune'
  samples: number
}

/**
 * Prédit la quantité du prochain biberon.
 * Moyenne pondérée des biberons des 10 derniers jours : plus de poids aux jours récents
 * (demi-vie 3 j) et aux biberons pris à une heure proche de celle visée (σ = 2 h).
 * On conseille de préparer le 80e centile pondéré, arrondi aux 5 ml supérieurs.
 */
export const predictNext = (sorted: Feed[], settings: Settings, at: Date): Prediction => {
  const bottles = sorted.filter((f) => f.bottleMl > 0 && !isOpen(f))
  const now = at.getTime()
  const targetH = at.getHours() + at.getMinutes() / 60
  const pts: { ml: number; w: number }[] = []
  for (const f of bottles) {
    const t = new Date(f.ts)
    const ageD = (now - t.getTime()) / 86400000
    if (ageD < 0 || ageD > 10) continue
    const h = t.getHours() + t.getMinutes() / 60
    let dh = Math.abs(h - targetH)
    if (dh > 12) dh = 24 - dh
    const w = Math.pow(0.5, ageD / 3) * (0.25 + Math.exp(-(dh * dh) / 8))
    pts.push({ ml: f.bottleMl, w })
  }
  if (pts.length >= 5) {
    const W = pts.reduce((s, p) => s + p.w, 0)
    const mean = pts.reduce((s, p) => s + p.ml * p.w, 0) / W
    const asc = [...pts].sort((a, b) => a.ml - b.ml)
    let acc = 0
    let q80 = asc[asc.length - 1].ml
    for (const p of asc) {
      acc += p.w
      if (acc / W >= 0.8) {
        q80 = p.ml
        break
      }
    }
    return {
      prepareMl: Math.min(300, roundUp5(q80)),
      expectedMl: Math.round(mean / 5) * 5,
      basis: 'historique',
      samples: pts.length,
    }
  }
  const dose = recommendedMl(settings, at)
  if (dose) {
    const perDay = Math.max(1, Math.round(1440 / settings.intervalMin))
    const ml = Math.min(300, roundUp5(dose / perDay))
    return { prepareMl: ml, expectedMl: ml, basis: 'dose', samples: pts.length }
  }
  return { prepareMl: 0, expectedMl: 0, basis: 'aucune', samples: pts.length }
}

/** Lait jeté (préparé − bu) sur les biberons où la quantité préparée est renseignée. */
export const wasteMl = (feeds: Feed[]): { wasted: number; prepared: number; tracked: number } => {
  let wasted = 0
  let prepared = 0
  let tracked = 0
  for (const f of feeds) {
    if (f.preparedMl == null || f.preparedMl <= 0 || isOpen(f)) continue
    tracked += 1
    prepared += f.preparedMl
    wasted += Math.max(0, f.preparedMl - f.bottleMl)
  }
  return { wasted, prepared, tracked }
}

/** Lait non bu par jour (biberons terminés uniquement). */
export const wasteByDay = (sorted: Feed[]): Map<string, number> => {
  const m = new Map<string, number>()
  for (const f of sorted)
    for (const b of bottlesOf(f))
      if (b.drunkMl != null) m.set(dayKey(f.ts), (m.get(dayKey(f.ts)) ?? 0) + b.preparedMl - b.drunkMl)
  return m
}

/** Fusion par identifiant : la version la plus récente (updatedAt) gagne. */
export const mergeFeeds = (
  a: Record<string, Feed>,
  b: Feed[],
): { merged: Record<string, Feed>; changed: boolean } => {
  const merged = { ...a }
  let changed = false
  for (const f of b) {
    const cur = merged[f.id]
    if (!cur || f.updatedAt > cur.updatedAt) {
      merged[f.id] = f
      changed = true
    }
  }
  return { merged, changed }
}

export const newId = (): string =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

// ---- Biberons à venir et tour de garde ----

export const UPCOMING_N = 6

export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Heures des `n` prochains biberons : dernier biberon + intervalle, puis toutes les `intervalMin`. */
export const slotTimes = (sorted: Feed[], intervalMin: number, n = UPCOMING_N): Date[] => {
  const last = sorted[sorted.length - 1]
  if (!last) return []
  const t0 = new Date(last.ts).getTime()
  return Array.from({ length: n }, (_, i) => new Date(t0 + (i + 1) * intervalMin * 60000))
}

/** Prénom choisi pour chaque biberon à venir (décalé des biberons enregistrés depuis le choix). */
export const dutyList = (sorted: Feed[], duty: Duty | undefined, n = UPCOMING_N): string[] => {
  const out = Array.from({ length: n }, () => '')
  if (!duty?.base || !duty.who?.length) return out
  const shift = sorted.filter((f) => f.ts > duty.base).length
  duty.who.slice(shift, shift + n).forEach((w, i) => (out[i] = w || ''))
  return out
}

/** Nouveau tour de garde après un appui sur `name` pour le biberon de rang `i` (nouvel appui = retour aux deux). */
export const toggleDuty = (sorted: Feed[], duty: Duty | undefined, i: number, name: string): Duty => {
  const who = dutyList(sorted, duty)
  who[i] = sameName(who[i], name) ? '' : name
  const last = sorted[sorted.length - 1]
  return { base: last ? last.ts : '', who }
}

/** Biberon pour lequel CE téléphone doit sonner : le premier sans prénom, ou avec le prénom de `me`. */
export const myNextFeedAt = (slots: Date[], who: string[], me: string): Date | null => {
  const i = slots.findIndex((_, k) => !who[k] || sameName(who[k], me))
  return i < 0 ? null : slots[i]
}

/** Prénoms proposés sur les boutons : ce téléphone et les autres auteurs récents (hors « Papier »), par ordre alphabétique. */
export const dutyNames = (sorted: Feed[], me: string, now: Date): string[] => {
  const since = now.getTime() - 4 * 86400000
  const count = new Map<string, number>()
  for (const f of sorted) {
    if (new Date(f.ts).getTime() < since || !f.author || sameName(f.author, 'Papier') || sameName(f.author, me)) continue
    count.set(f.author, (count.get(f.author) ?? 0) + 1)
  }
  const others = [...count.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n)
  return [me, ...others].filter(Boolean).slice(0, 2).sort((a, b) => a.localeCompare(b, 'fr'))
}

/** Anciens prénoms d'un même parent (avant renommage du profil). */
const AUTHOR_ALIAS: Record<string, string> = { babou: 'Karine' }
export const authorOf = (name: string) => AUTHOR_ALIAS[name.trim().toLowerCase()] ?? name.trim()

export interface GiverStat {
  name: string
  count: number
  ml: number
  night: number // biberons donnés entre 21 h et 6 h
}

/** Qui donne les biberons (sessions avec un biberon terminé ou en cours). Les saisies « Papier » sont comptées à part. */
export const bottleGivers = (feeds: Feed[]): { givers: GiverStat[]; paper: number; total: number } => {
  const by = new Map<string, GiverStat>()
  let paper = 0
  for (const f of feeds) {
    if (!bottlesOf(f).some((b) => b.preparedMl > 0)) continue
    if (!f.author || sameName(f.author, 'Papier')) {
      paper++
      continue
    }
    const name = authorOf(f.author)
    const key = name.toLowerCase()
    const g = by.get(key) ?? { name, count: 0, ml: 0, night: 0 }
    const h = new Date(f.ts).getHours()
    g.count++
    g.ml += f.bottleMl || 0
    if (h >= 21 || h < 6) g.night++
    by.set(key, g)
  }
  const givers = [...by.values()].sort((a, b) => b.count - a.count)
  return { givers, paper, total: givers.reduce((s, g) => s + g.count, 0) }
}
