import { multiText } from './diaper/model'
// Tableaux « Journal » (une ligne par biberon) et « Synthèse par jour », communs à l'export xlsx et à Google Sheets.
import { latchScore, bottlesOf, breastSecs, dayKey, dayTotals, wasteByDay, Feed, hhmm, isOpen, recommendedMl, rowsForDay, Settings } from './model'

/** Secondes → minutes à une décimale. */
const min1 = (sec: number) => Math.round(sec / 6) / 10

export type Cell = string | number | boolean
export interface Table {
  headers: string[]
  rows: Cell[][]
}

export const JOURNAL_HEADERS = [
  'Date', 'N° session', 'Biberon', 'Laps (min)', 'Heure', 'Sein gauche (min)', 'Sein droit (min)', 'Sein total (min)', 'Qté préparée (ml)', 'Non bu (ml)',
  'Qté bue (ml)', 'Non bu cumulé (ml)', 'Total bu session (ml)', 'Qté lait cumulée (ml)', 'Prochain biberon',
  'Selle', 'Urine', 'Vit. D', 'Nombril', 'Température (°C)', 'Observations', 'Saisi par', 'LATCH (/10)', 'Détail selle', 'Détail urine',
]
/** Colonnes booléennes (cases à cocher dans Google Sheets). */
export const CHECK_COLUMNS = ['Selle', 'Urine', 'Vit. D', 'Nombril']

export const SYNTH_HEADERS = ['Date', 'Sessions', 'Biberons', 'Préparé (ml)', 'Non bu (ml)', 'Total bu (ml)', 'Dose recommandée (ml)', '% de la dose', 'Non bu cumulé (ml)', 'Sein total (min)']

export const journalTable = (sorted: Feed[], settings: Settings): Table => {
  const rows: Cell[][] = []
  let wasted = 0 // cumul du lait non bu depuis le premier biberon
  const days = [...new Set(sorted.map((f) => dayKey(f.ts)))]
  for (const d of days)
    for (const r of rowsForDay(sorted, d, settings.intervalMin)) {
      const bs = bottlesOf(r)
      const lines = bs.length ? bs : [null]
      lines.forEach((b, i) => {
        const first = i === 0
        if (b && b.drunkMl != null) wasted += b.preparedMl - b.drunkMl
        rows.push([
          d,
          r.no,
          !b ? 'Tétée' : first ? 'Biberon' : `Complément ${i}`,
          first ? r.lapsMin ?? '' : '',
          hhmm(!first && b?.ts ? b.ts : r.ts),
          first && r.breastMin ? min1(breastSecs(r, new Date(r.ts)).L) : '',
          first && r.breastMin ? min1(breastSecs(r, new Date(r.ts)).R) : '',
          first ? r.breastMin || '' : '',
          b ? b.preparedMl : '',
          b && b.drunkMl != null ? b.preparedMl - b.drunkMl : '',
          !b ? '' : b.drunkMl == null ? 'en cours' : b.drunkMl,
          b && b.drunkMl != null ? wasted : '',
          first ? (isOpen(r) ? 'en cours' : r.bottleMl || '') : '',
          first ? r.cumulMl : '',
          first ? hhmm(r.nextAt) : '',
          first && r.stool,
          first && r.urine,
          first && r.vitD,
          first && r.navel,
          first ? r.tempC ?? '' : '',
          first ? r.notes : '',
          r.author,
          first && r.latch ? latchScore(r.latch) : '',
          first && r.stool && r.stoolInfo ? [multiText(r.stoolInfo.color), multiText(r.stoolInfo.texture), r.stoolInfo.size].filter(Boolean).join(', ') : '',
          first && r.urine && r.urineInfo ? [r.urineInfo.color, r.urineInfo.size].filter(Boolean).join(', ') : '',
        ])
      })
    }
  return { headers: JOURNAL_HEADERS, rows }
}

export const synthTable = (sorted: Feed[], settings: Settings): Table => {
  const totals = dayTotals(sorted)
  const bottlesPerDay = new Map<string, number>()
  for (const f of sorted) bottlesPerDay.set(dayKey(f.ts), (bottlesPerDay.get(dayKey(f.ts)) ?? 0) + bottlesOf(f).length)
  const wasteDay = wasteByDay(sorted)
  let cumul = 0
  const rows = [...totals.entries()].map(([d, t]): Cell[] => {
    const w = wasteDay.get(d) ?? 0
    cumul += w
    const reco = recommendedMl(settings, new Date(`${d}T12:00:00`))
    return [d, t.count, bottlesPerDay.get(d) ?? 0, t.ml + w, w, t.ml, reco ?? '', reco ? Math.round((t.ml / reco) * 100) : '', cumul, t.breastMin || '']
  })
  return { headers: SYNTH_HEADERS, rows }
}
