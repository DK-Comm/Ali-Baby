// Commandes vocales : phrase reconnue → liste d'actions. Pur, testé, sans dépendance à l'appli.
import type { Side } from '../model'

export type VoiceAction =
  | { kind: 'bottle'; ml: number }
  | { kind: 'complement'; ml: number }
  | { kind: 'drunk'; ml: number }
  | { kind: 'rest'; ml: number }
  | { kind: 'breastStart'; side: Side }
  | { kind: 'breastStop' }
  | { kind: 'flag'; flag: 'stool' | 'urine' | 'vitD' | 'navel' }
  | { kind: 'temp'; c: number }
  | { kind: 'note'; text: string }
  | { kind: 'diaper'; pee: boolean; poo: boolean }

const UNITS: Record<string, number> = {
  zéro: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10,
  onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, trente: 30, quarante: 40,
  cinquante: 50, soixante: 60, cent: 100, cents: 100,
}

/** Nombres écrits en lettres (« quatre-vingt-dix », « cent vingt ») → chiffres, le reste inchangé. */
export const wordsToDigits = (text: string): string =>
  text.replace(/\b((?:(?:zéro|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|et)[\s-]*)+)\b/gi, (m) => {
    const words = m.toLowerCase().split(/[\s-]+/).filter((w) => w && w !== 'et')
    if (!words.length || words.every((w) => !(w.replace(/s$/, '') in UNITS || w in UNITS))) return m
    let total = 0
    let cur = 0
    for (const raw of words) {
      const w = raw === 'vingts' ? 'vingt' : raw
      const v = UNITS[w]
      if (v == null) return m
      if (w === 'cent' || w === 'cents') cur = (cur || 1) * 100
      else if (w === 'vingt' && cur === 4) cur = 80 // quatre-vingt(s)
      else cur += v
    }
    total += cur
    return `${total}${/\s$/.test(m) ? ' ' : ''}`
  })

const norm = (s: string) =>
  wordsToDigits(s.toLowerCase())
    .replace(/(\d)\s*(?:point|virgule)\s*(\d)/g, '$1.$2')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/\bml\b|millilitres?|milli-litres?/g, ' ')
    .replace(/['’]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const NUM = '(\\d{1,3})'
const clampMl = (n: number) => Math.max(5, Math.min(300, Math.round(n / 5) * 5))

export const parseVoice = (input: string): VoiceAction[] => {
  const raw = input.trim()
  if (!raw) return []
  const out: VoiceAction[] = []
  // « note : … » / « observation … » prend toute la suite de la phrase
  const noteM = raw.match(/\b(?:note|observation|remarque)s?\s*[:,]?\s*(.+)$/i)
  const head = noteM ? raw.slice(0, noteM.index) : raw
  const t = norm(head)

  const take = (re: RegExp, f: (m: RegExpMatchArray) => VoiceAction | null) => {
    const m = t.match(re)
    if (m) {
      const a = f(m)
      if (a) out.push(a)
    }
    return !!m
  }

  take(new RegExp(`\\bcompl[ée]ment(?: de)? ${NUM}`), (m) => ({ kind: 'complement', ml: clampMl(+m[1]) }))
  take(new RegExp(`\\b(?:biberon|prépar[ée]?r?|préparé)(?: de| à)? ${NUM}`), (m) => ({ kind: 'bottle', ml: clampMl(+m[1]) }))
  take(new RegExp(`\\b(?:a |as |ai )?(?:bu|boit|tout bu)(?: de)? ${NUM}`), (m) => ({ kind: 'drunk', ml: clampMl(+m[1]) }))
  take(new RegExp(`\\b(?:il |elle )?reste ${NUM}`), (m) => ({ kind: 'rest', ml: Math.max(0, Math.min(300, Math.round(+m[1] / 5) * 5)) }))
  if (/\btout bu\b|\bfini (?:le |son )?biberon\b/.test(t) && !out.some((a) => a.kind === 'drunk' || a.kind === 'rest')) out.push({ kind: 'rest', ml: 0 })

  const stop = /\b(?:fin|stop|arr[êe]t(?:e|er)?|termin[ée]e?)(?: de la| du| de)? (?:t[ée]t[ée]e|sein|allaitement)\b/.test(t)
  if (stop) out.push({ kind: 'breastStop' })
  else {
    const m = t.match(/\b(?:d[ée]but|commence|d[ée]marre|lance)?\s*(?:t[ée]t[ée]e|sein|allaitement)(?: (?:à |du côté |côté )?(gauche|droit|droite))?/)
    if (m && /(sein|t[ée]t[ée]e|allaitement)/.test(m[0]) && (/d[ée]but|commence|d[ée]marre|lance/.test(m[0]) || m[1]))
      out.push({ kind: 'breastStart', side: m[1] && m[1].startsWith('droit') ? 'R' : 'L' })
  }

  // « couche caca », « couche pipi », « couche les deux » : couche notée à part, hors repas
  const cm = t.match(/\bcouche\b(.*)/)
  if (cm) {
    const rest = cm[1]
    const poo = /caca|selle|popo|les (?:deux|2)\b/.test(rest)
    const pee = /pipi|urine|mouillée|les (?:deux|2)\b/.test(rest) || !poo
    out.push({ kind: 'diaper', pee, poo })
  } else {
    if (/\b(?:selles?|caca|popo)\b/.test(t)) out.push({ kind: 'flag', flag: 'stool' })
    if (/\b(?:urines?|pipi)\b/.test(t)) out.push({ kind: 'flag', flag: 'urine' })
  }
  if (/\bvitamine(?: d| dé)?\b|\bvit d\b/.test(t)) out.push({ kind: 'flag', flag: 'vitD' })
  if (/\bnombril\b/.test(t)) out.push({ kind: 'flag', flag: 'navel' })

  const tm = t.match(/\b(?:temp[ée]rature|fi[èe]vre|temp)(?: de| à)? (\d{2}(?:\.\d)?)/)
  if (tm) {
    const c = +tm[1]
    if (c >= 34 && c <= 42) out.push({ kind: 'temp', c })
  }

  if (noteM && noteM[1].trim()) out.push({ kind: 'note', text: noteM[1].trim().replace(/^./, (c) => c.toUpperCase()) })
  return out
}

/** Libellé court d'une action, pour la confirmation. */
export const actionLabel = (a: VoiceAction): string => {
  switch (a.kind) {
    case 'bottle': return `🍼 Biberon ${a.ml} ml préparés`
    case 'complement': return `➕ Complément ${a.ml} ml`
    case 'drunk': return `✓ Bu ${a.ml} ml`
    case 'rest': return a.ml ? `↩︎ Reste ${a.ml} ml` : '✓ Tout bu'
    case 'breastStart': return `🤱 Début sein ${a.side === 'L' ? 'gauche' : 'droit'}`
    case 'breastStop': return '⏹ Fin de tétée'
    case 'flag': return { stool: '💩 Selle', urine: '💧 Urine', vitD: '☀️ Vitamine D', navel: '🩹 Nombril' }[a.flag]
    case 'temp': return `🌡 ${String(a.c).replace('.', ',')} °C`
    case 'note': return `📝 « ${a.text} »`
    case 'diaper': return `🧷 Couche ${a.pee && a.poo ? 'pipi + caca' : a.poo ? 'caca' : 'pipi'}`
  }
}
