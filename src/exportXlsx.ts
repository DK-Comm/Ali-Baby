import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import * as XLSX from 'xlsx'
import { dayKey, Feed, Settings } from './model'
import { journalTable, synthTable, Table } from './rows'
import { diaperTable } from './diaper/model'
import { getState } from './store'

const sheet = (t: Table, widths: number[]) => {
  const ws = XLSX.utils.aoa_to_sheet([t.headers, ...t.rows.map((r) => r.map((c) => (c === true ? 'Oui' : c === false ? '' : c)))])
  ws['!cols'] = widths.map((wch) => ({ wch }))
  return ws
}

export const buildWorkbook = (sorted: Feed[], settings: Settings): XLSX.WorkBook => {
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, sheet(journalTable(sorted, settings), [12, 10, 14, 10, 7, 15, 14, 14, 15, 12, 15, 16, 18, 18, 15, 6, 6, 6, 8, 14, 40, 12]), 'Journal')
  XLSX.utils.book_append_sheet(wb, sheet(synthTable(sorted, settings), [12, 9, 9, 13, 20, 12, 11, 17, 16]), 'Synthèse par jour')
  const dt = diaperTable(Object.values(getState().diapers ?? {}))
  if (dt.rows.length) XLSX.utils.book_append_sheet(wb, sheet(dt, [12, 7, 6, 6, 10, 11, 10, 14, 14, 12]), 'Couches')
  return wb
}

/** Sauvegarde ponctuelle au format Excel (le tableur Google, lui, se remplit tout seul). */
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
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
