import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import * as XLSX from 'xlsx'
import { bottlesOf, dayKey, dayTotals, Feed, hhmm, isOpen, recommendedMl, rowsForDay, Settings } from './model'

const oui = (b: boolean) => (b ? 'Oui' : '')

export const buildWorkbook = (sorted: Feed[], settings: Settings): XLSX.WorkBook => {
  const days = [...new Set(sorted.map((f) => dayKey(f.ts)))]
  const journal: Record<string, unknown>[] = []
  // Une ligne par biberon ; les informations de session figurent sur la première ligne de la session.
  for (const d of days)
    for (const r of rowsForDay(sorted, d, settings.intervalMin)) {
      const bs = bottlesOf(r)
      const lines = bs.length ? bs : [null]
      lines.forEach((b, i) =>
        journal.push({
          Date: d,
          'N° session': r.no,
          Biberon: !b ? 'Tétée' : i === 0 ? 'Biberon' : `Complément ${i}`,
          'Laps (min)': i === 0 ? r.lapsMin ?? '' : '',
          Heure: hhmm(i > 0 && b?.ts ? b.ts : r.ts),
          'Temps sein (min)': i === 0 ? r.breastMin || '' : '',
          'Qté préparée (ml)': b ? b.preparedMl : '',
          'Qté bue (ml)': !b ? '' : b.drunkMl == null ? 'en cours' : b.drunkMl,
          'Reste non bu (ml)': b && b.drunkMl != null ? b.preparedMl - b.drunkMl : '',
          'Total bu session (ml)': i === 0 ? (isOpen(r) ? 'en cours' : r.bottleMl || '') : '',
          'Qté lait cumulée (ml)': i === 0 ? r.cumulMl : '',
          'Prochain biberon': i === 0 ? hhmm(r.nextAt) : '',
          Selle: i === 0 ? oui(r.stool) : '',
          Urine: i === 0 ? oui(r.urine) : '',
          'Vit. D': i === 0 ? oui(r.vitD) : '',
          Nombril: i === 0 ? oui(r.navel) : '',
          'Température (°C)': i === 0 ? r.tempC ?? '' : '',
          Observations: i === 0 ? r.notes : '',
          'Saisi par': r.author,
        }),
      )
    }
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
  ws1['!cols'] = [12, 10, 14, 10, 7, 14, 15, 12, 15, 18, 18, 15, 6, 6, 6, 8, 14, 40, 12].map((wch) => ({ wch }))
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
