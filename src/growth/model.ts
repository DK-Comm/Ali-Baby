// Silo « Poids » : suivi de croissance (poids, taille, périmètre crânien). Indépendant du suivi des biberons.

export interface Measure {
  id: string
  date: string // YYYY-MM-DD — une fiche par jour, complétée métrique par métrique
  weightG: number | null
  heightCm: number | null
  headCm: number | null
  author: string
  /** Qui a mesuré : professionnel (va dans le carnet de vaccination) ou maison. Absent = maison, sauf le jour de la naissance. */
  by?: 'pro' | 'home'
  /** Heure de chaque mesure (HH:MM), quand elle a été saisie depuis la carte flottante. */
  times?: Partial<Record<MetricKey, string>>
  updatedAt: string
  deleted?: boolean
}

export type MetricKey = 'weightG' | 'heightCm' | 'headCm'

export interface Metric {
  key: MetricKey
  label: string
  short: string
  unit: string
  min: number
  max: number
  step: number
  start: number // valeur proposée pour la toute première mesure
  major: number // graduation principale de la réglette
  fmt: (v: number) => string
  fmtDelta: (v: number) => string // écart entre deux mesures (valeur absolue)
}

const fr = (v: number, digits: number) => v.toFixed(digits).replace('.', ',')

export const METRICS: Metric[] = [
  { key: 'weightG', label: 'Poids', short: 'Poids', unit: 'kg', min: 1000, max: 20000, step: 5, start: 3300, major: 100, fmt: (v) => `${fr(v / 1000, 3)} kg`, fmtDelta: (v) => `${Math.round(v)} g` },
  { key: 'heightCm', label: 'Taille', short: 'Taille', unit: 'cm', min: 30, max: 110, step: 0.1, start: 50, major: 1, fmt: (v) => `${fr(v, 1)} cm`, fmtDelta: (v) => `${fr(v, 1)} cm` },
  { key: 'headCm', label: 'Périmètre crânien', short: 'Crâne', unit: 'cm', min: 25, max: 60, step: 0.1, start: 35, major: 1, fmt: (v) => `${fr(v, 1)} cm`, fmtDelta: (v) => `${fr(v, 1)} cm` },
]

/** Qui a mesuré : valeur saisie, sinon « professionnel » le jour de la naissance (mesure de l'hôpital), sinon maison. */
export const measuredBy = (m: Pick<Measure, 'by' | 'date'> | undefined, birthDate: string): 'pro' | 'home' =>
  m?.by ?? (m && birthDate && m.date === birthDate ? 'pro' : 'home')

export const liveMeasures = (m: Record<string, Measure>): Measure[] =>
  Object.values(m)
    .filter((x) => !x.deleted)
    .sort((a, b) => a.date.localeCompare(b.date))

export interface Point {
  date: string
  value: number
}

export const series = (sorted: Measure[], key: MetricKey): Point[] =>
  sorted.filter((m) => m[key] != null).map((m) => ({ date: m.date, value: m[key] as number }))

const days = (a: string, b: string) => Math.round((new Date(`${b}T12:00:00`).getTime() - new Date(`${a}T12:00:00`).getTime()) / 86400000)

export interface Trend {
  last: Point
  prev: Point | null
  delta: number | null // écart avec la mesure précédente
  days: number | null
  perDay: number | null // évolution moyenne par jour depuis la mesure précédente
}

export const trend = (pts: Point[]): Trend | null => {
  if (!pts.length) return null
  const last = pts[pts.length - 1]
  const prev = pts.length > 1 ? pts[pts.length - 2] : null
  if (!prev) return { last, prev: null, delta: null, days: null, perDay: null }
  const d = days(prev.date, last.date)
  const delta = Math.round((last.value - prev.value) * 100) / 100
  return { last, prev, delta, days: d, perDay: d > 0 ? delta / d : null }
}

export const snap = (m: Metric, v: number): number => {
  const s = Math.round(v / m.step) * m.step
  return Math.min(m.max, Math.max(m.min, Math.round(s * 100) / 100))
}

export const GROWTH_HEADERS = ['Date', 'Âge (jours)', 'Poids (g)', 'Prise de poids (g/jour)', 'Taille (cm)', 'Périmètre crânien (cm)', 'Saisi par']

/** Tableau envoyé au tableur Google (onglet « Croissance »). */
export const growthTable = (sorted: Measure[], birthDate: string) => {
  let prevW: Point | null = null
  const rows = sorted.map((m) => {
    let gain: number | string = ''
    if (m.weightG != null) {
      if (prevW && days(prevW.date, m.date) > 0) gain = Math.round((m.weightG - prevW.value) / days(prevW.date, m.date))
      prevW = { date: m.date, value: m.weightG }
    }
    return [m.date, birthDate ? days(birthDate, m.date) : '', m.weightG ?? '', gain, m.heightCm ?? '', m.headCm ?? '', m.author]
  })
  return { headers: GROWTH_HEADERS, rows }
}
