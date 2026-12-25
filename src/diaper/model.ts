// Journal des couches : urine / selle à l'heure exacte, hors repas, et analyse des selles.
import { bottlesOf, Feed } from '../model'

export type PooColor = 'jaune' | 'vert' | 'brun' | 'rouge' | 'noir' | 'blanc'
export type PooTexture = 'liquide' | 'molle' | 'granuleuse' | 'dure'
export type PooSize = 'petite' | 'moyenne' | 'grosse'

export interface Diaper {
  id: string
  ts: string
  pee: boolean
  poo: boolean
  color?: string | null // plusieurs possibles : « brun,vert »
  texture?: string | null // plusieurs possibles : « molle,granuleuse »
  size?: PooSize | null
  urineColor?: string | null
  urineSize?: string | null
  author: string
  updatedAt: string
  deleted?: boolean
}

/** Choix multiples stockés en texte « a,b » (compatible avec les anciennes valeurs simples). */
export const multiList = (v?: string | null): string[] => (v ? v.split(',').filter(Boolean) : [])
export const multiHas = (v: string | null | undefined, id: string) => multiList(v).includes(id)
export const multiToggle = (v: string | null | undefined, id: string): string | null => {
  const l = multiList(v)
  const next = l.includes(id) ? l.filter((x) => x !== id) : [...l, id]
  return next.length ? next.join(',') : null
}
export const multiText = (v?: string | null) => multiList(v).join(' + ')

export const COLORS: { id: PooColor; label: string; css: string; alert?: 'urgent' | 'consult' }[] = [
  { id: 'jaune', label: 'Jaune', css: '#e9c43a' },
  { id: 'vert', label: 'Vert', css: '#7a9a3a' },
  { id: 'brun', label: 'Brun', css: '#8a5a2b' },
  { id: 'rouge', label: 'Rouge', css: '#c0392b', alert: 'urgent' },
  { id: 'noir', label: 'Noir', css: '#222', alert: 'urgent' },
  { id: 'blanc', label: 'Blanc / gris', css: '#e8e8e8', alert: 'consult' },
]
export const URINE_COLORS: { id: string; label: string; css: string; alert?: boolean }[] = [
  { id: 'claire', label: 'Claire', css: '#fbf3c4' },
  { id: 'foncee', label: 'Foncée', css: '#e9c43a', alert: true },
  { id: 'rosee', label: 'Rosée', css: 'repeating-linear-gradient(45deg,#f2b28a 0 4px,#fff 4px 8px)' },
]
export const URINE_SIZES: { id: string; label: string }[] = [
  { id: 'petite', label: 'Petite' },
  { id: 'moyenne', label: 'Moyenne' },
  { id: 'lourde', label: 'Lourde' },
]

export const TEXTURES: { id: PooTexture; label: string }[] = [
  { id: 'liquide', label: 'Liquide' },
  { id: 'molle', label: 'Molle' },
  { id: 'granuleuse', label: 'Granuleuse' },
  { id: 'dure', label: 'Dure' },
]
export const SIZES: { id: PooSize; label: string }[] = [
  { id: 'petite', label: 'Petite' },
  { id: 'moyenne', label: 'Moyenne' },
  { id: 'grosse', label: 'Grosse' },
]

export interface Ev {
  at: number
  source: 'couche' | 'repas'
  size?: PooSize | null
}

const H = 3600000
/** Une case cochée dans un repas et une couche notée à moins de 45 min : même événement. */
const SAME = 45 * 60000

const events = (diapers: Diaper[], feeds: Feed[], kind: 'poo' | 'pee'): Ev[] => {
  const out: Ev[] = diapers.filter((d) => !d.deleted && d[kind]).map((d) => ({ at: new Date(d.ts).getTime(), source: 'couche' as const, size: kind === 'poo' ? d.size : null }))
  for (const f of feeds) {
    if (f.deleted || !(kind === 'poo' ? f.stool : f.urine)) continue
    const at = new Date(f.ts).getTime()
    if (!out.some((e) => e.source === 'couche' && Math.abs(e.at - at) < SAME)) out.push({ at, source: 'repas', size: kind === 'poo' ? (f.stoolInfo?.size as PooSize | undefined) : null })
  }
  return out.sort((a, b) => a.at - b.at)
}
export const stoolEvents = (diapers: Diaper[], feeds: Feed[]) => events(diapers, feeds, 'poo')
export const peeEvents = (diapers: Diaper[], feeds: Feed[]) => events(diapers, feeds, 'pee')

const quantile = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b)
  if (!s.length) return 0
  const i = (s.length - 1) * q
  const lo = Math.floor(i)
  return s[lo] + (s[Math.min(s.length - 1, lo + 1)] - s[lo]) * (i - lo)
}

/** Début de chaque prise (biberon ou tétée), en ms. */
const intakes = (feeds: Feed[]) =>
  feeds.filter((f) => !f.deleted && (bottlesOf(f).some((b) => b.preparedMl > 0) || f.breastMin > 0 || f.breastStart)).map((f) => new Date(f.ts).getTime()).sort((a, b) => a - b)

export interface StoolStats {
  last: number | null
  count: number
  timed: number // selles notées à l'heure (bouton Couche)
  intervalsH: number[]
  typicalH: [number, number] | null // écart habituel (25e – 75e centile)
  byHour: number[] // 8 tranches de 3 h
  afterIntakeMin: number | null // délai médian après le début d'une prise
  afterIntakeShare: number | null // part des selles dans l'heure qui suit une prise
  wetToday: number
  wetPerDay: number | null // moyenne sur les 7 derniers jours complets
  next: [number, number] | null // fourchette de la prochaine selle
  reliable: boolean
}

export const RELIABLE_N = 20

/** Onglet « Couches » du tableur et de l'export. */
export const diaperTable = (diapers: Diaper[]) => ({
  headers: ['Date', 'Heure', 'Urine', 'Selle', 'Couleur', 'Texture', 'Quantité', 'Urine : couleur', 'Urine : quantité', 'Saisi par'],
  rows: diapers
    .filter((d) => !d.deleted)
    .sort((a, b) => a.ts.localeCompare(b.ts))
    .map((d) => {
      const t = new Date(d.ts)
      const p = (n: number) => String(n).padStart(2, '0')
      return [`${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}`, `${p(t.getHours())}:${p(t.getMinutes())}`, d.pee, d.poo, multiText(d.color), multiText(d.texture), d.size ?? '', d.urineColor ?? '', d.urineSize ?? '', d.author] as (string | boolean)[]
    }),
})

export const stoolStats = (diapers: Diaper[], feeds: Feed[], now = new Date(), days = 14): StoolStats => {
  const from = now.getTime() - days * 24 * H
  const all = stoolEvents(diapers, feeds)
  const end = now.getTime() + 5 * 60000 // l'horloge de l'écran avance à la minute : une couche notée à l'instant compte
  const ev = all.filter((e) => e.at >= from && e.at <= end)
  const last = all.length ? all[all.length - 1].at : null
  const intervalsH = all.slice(1).map((e, i) => (e.at - all[i].at) / H).filter((_, i) => all[i + 1].at >= from)
  const recent = intervalsH.slice(-20)
  const typicalH: [number, number] | null = recent.length >= 3 ? [quantile(recent, 0.25), quantile(recent, 0.75)] : null
  const byHour = Array.from({ length: 8 }, () => 0)
  for (const e of ev) byHour[Math.floor(new Date(e.at).getHours() / 3)]++
  // Délai depuis la dernière prise (seules les selles notées à l'heure sont précises)
  const ins = intakes(feeds)
  const delays: number[] = []
  for (const e of ev.filter((x) => x.source === 'couche')) {
    const before = ins.filter((t) => t <= e.at)
    if (before.length) delays.push((e.at - before[before.length - 1]) / 60000)
  }
  const pees = peeEvents(diapers, feeds)
  const dayStart = new Date(now)
  dayStart.setHours(0, 0, 0, 0)
  const wetToday = pees.filter((e) => e.at >= dayStart.getTime() && e.at <= end).length
  const weekFrom = dayStart.getTime() - 7 * 24 * H
  const weekPees = pees.filter((e) => e.at >= weekFrom && e.at < dayStart.getTime())
  const timed = ev.filter((e) => e.source === 'couche').length
  return {
    last,
    count: ev.length,
    timed,
    intervalsH,
    typicalH,
    byHour,
    afterIntakeMin: delays.length >= 3 ? quantile(delays, 0.5) : null,
    afterIntakeShare: delays.length >= 3 ? delays.filter((d) => d <= 60).length / delays.length : null,
    wetToday,
    wetPerDay: weekPees.length ? weekPees.length / 7 : null,
    next: last != null && typicalH ? [last + typicalH[0] * H, last + typicalH[1] * H] : null,
    reliable: timed >= RELIABLE_N,
  }
}

/** « 1 j 4 h », « 5 h 20 », « 40 min ». */
export const fmtSince = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60000))
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} h ${String(m % 60).padStart(2, '0')}`
  return `${Math.floor(h / 24)} j ${h % 24} h`
}
export const fmtHours = (h: number) => (h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${Math.round(h)} h` : `${(h / 24).toFixed(1).replace('.', ',')} j`)
