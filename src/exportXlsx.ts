import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import * as XLSX from 'xlsx'
import { bottlesOf, dayKey, dayTotals, Feed, hhmm, isOpen, recommendedMl, rowsForDay, Settings } from './model'

const oui = (b: boolean) => (b ? 'Oui' : '')

export const buildWorkbook = (sorted: Feed[], settings: Settings): XLSX.WorkBook => {
  const days = [...new Set(sorted.map((f) => dayKey(f.ts)))]
  const journal: Record<string, unknown>[] = []
  for (const d of days)
    for (const r of rowsForDay(sorted, d, settings.intervalMin))
      journal.push({
        Date: d,
        'N°': r.no,
        'Laps (min)': r.lapsMin ?? '',
        Heure: hhmm(r.ts),
        'Temps sein (min)': r.breastMin || '',
        'Qté préparée (ml)': r.preparedMl ?? '',
        'Qté bue (ml)': isOpen(r) ? 'en cours' : r.bottleMl || '',
        'Reste non bu (ml)': !isOpen(r) && r.preparedMl ? r.preparedMl - r.bottleMl : '',
        Compléments: Math.max(0, bottlesOf(r).length - 1) || '',
        'Qté lait cumulée (ml)': r.cumulMl,
        'Prochain biberon': hhmm(r.nextAt),
        Selle: oui(r.stool),
        Urine: oui(r.urine),
        'Vit. D': oui(r.vitD),
        Nombril: oui(r.navel),
        'Température (°C)': r.tempC ?? '',
        Observations: r.notes,
        'Saisi par': r.author,
      })
  const totals = dayTotals(sorted)
  const synth = days.map((d) => {
    const t = totals.get(d)!
    const reco = recommendedMl(settings, new Date(`${d}T12:00:00`))
    return {
      Date: d,
      Biberons: t.count,
      'Total bu (ml)': t.ml,
      'Dose recommandée (ml)': reco ?? '',
      '% de la dose': reco ? Math.round((t.ml / reco) * 100) : '',
      'Temps sein (min)': t.breastMin || '',
    }
  })
  const wb = XLSX.utils.book_new()
  const ws1 = XLSX.utils.json_to_sheet(journal)
  ws1['!cols'] = [12, 5, 10, 7, 14, 15, 12, 15, 12, 18, 15, 6, 6, 6, 8, 14, 40, 12].map((wch) => ({ wch }))
  XLSX.utils.book_append_sheet(wb, ws1, 'Journal')
  const ws2 = XLSX.utils.json_to_sheet(synth)
  ws2['!cols'] = [12, 9, 13, 20, 12, 16].map((wch) => ({ wch }))
  XLSX.utils.book_append_sheet(wb, ws2, 'Synthèse par jour')
  return wb
}

export const exportXlsx = async (sorted: Feed[], settings: Settings): Promise<void> => {
  const wb = buildWorkbook(sorted, settings)
  const name = `ali-baby-${dayKey(new Date())}.xlsx`
  if (Capacitor.isNativePlatform()) {
    const data = XLSX.write(wb, { bookType: 'xlsx', type: 'base64' })
    const { uri } = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache })
    await Share.share({ title: name, files: [uri] })
    return
  }
  const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  const url = URL.createObjectURL(
    new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
