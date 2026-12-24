// Guide : recherche plein texte dans un livre PDF importé sur le téléphone (rien n'est envoyé ailleurs).
// Ce module est pur : il reçoit les morceaux de texte positionnés de chaque page (extraits par pdf.js)
// et construit le livre consultable : texte, titre et chapitre par page, numéro imprimé, index du livre.

/** Morceau de texte d'une page : [texte, x, y, hauteur de police, pivoté (0/1)]. */
export type RawItem = [string, number, number, number, number]
export interface RawPage { items: RawItem[] }

export const BOOK_VERSION = 2

export interface BookPage {
  /** Numéro imprimé sur la page (null : pas de numéro, ex. couverture). */
  n: number | null
  title: string
  chapter: string
  text: string
  /** Page de l'index du livre (exclue des passages). */
  isIndex?: boolean
}
export interface IndexRef { label: string; pages: number[] }
export interface IndexEntry {
  term: string
  pages: number[]
  subs: IndexRef[]
  see: string[]
}
export interface Book {
  /** Version du format : un livre lu par une version plus ancienne est relu depuis le PDF gardé sur le téléphone. */
  v?: number
  title: string
  pages: BookPage[]
  /** Numéro imprimé = numéro dans le PDF − offset. */
  offset: number
  index: IndexEntry[]
}

/* ------------------------------------------------------------------ */
/* Texte                                                               */
/* ------------------------------------------------------------------ */

export const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/[’`]/g, "'")
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')

const STOP = new Set(
  (
    'a au aux avec ce ces cet cette dans de des du elle elles en est et etre il ils je la le les leur leurs lui ma mais me mes moi mon ne nos notre nous on ou par pas pour qu que qui sa se ses son sur ta te tes toi ton tu un une vos votre vous y ' +
    'apres avant quand comment pourquoi quoi quel quelle quels quelles faire fait faut peut peux dois doit tres plus moins bien beaucoup trop ' +
    'mon bebe ma fille fils enfant enfants bebes ai as avons avez ont suis es sommes etes sont was est-ce ca cela ceci tout tous toute toutes si'
  ).split(' '),
)

/** Mots significatifs d'un texte, normalisés (sans accents, minuscules, sans mots vides). */
export const words = (s: string): string[] =>
  norm(s)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2 && !STOP.has(w))

/** Racine de recherche : un mot de requête correspond aux mots de la page qui commencent par elle. */
export const stem = (w: string): string => {
  let x = w.replace(/(s|x)$/, '')
  if (x.length <= 4) return x // mots courts : correspondance exacte (rot ≠ rotavirus)
  x = x.replace(/e$/, '')
  return x.length >= 7 ? x.slice(0, 6) : x
}
// Racine courte : même racine exigée (selle = selles, rot ≠ rotavirus) ; sinon, début de mot.
const matches = (token: string, st: string) => (st.length <= 4 ? stem(token) === st : token.startsWith(st))

/** Synonymes du langage courant vers le vocabulaire du livre. */
export const SYNONYMS: Record<string, string[]> = {
  pleure: ['pleurs', 'coliques'],
  pleurs: ['coliques'],
  pleurer: ['pleurs'],
  crie: ['pleurs'],
  dodo: ['sommeil', 'dormir'],
  dort: ['sommeil'],
  dormir: ['sommeil'],
  nuit: ['sommeil'],
  reveil: ['sommeil'],
  caca: ['selles'],
  echarpe: ['porte-bebe'],
  porte: ['porte-bebe'],
  tetee: ['allaitement', 'sein', 'boire'],
  tetees: ['allaitement', 'sein', 'boire'],
  pipi: ['urine'],
  couche: ['couches'],
  rot: ['roter', 'eructation'],
  roter: ['rot'],
  vomit: ['vomissements'],
  vomi: ['vomissements'],
  recrache: ['regurgitations'],
  regurgite: ['regurgitations'],
  fievre: ['temperature'],
  chaud: ['fievre', 'temperature'],
  tete: ['tetee', 'allaitement'],
  sein: ['allaitement', 'tetee'],
  seins: ['allaitement'],
  allaiter: ['allaitement'],
  biberon: ['boire', 'preparations'],
  lait: ['boire', 'preparations'],
  formule: ['preparations commerciales'],
  dents: ['dentition', 'poussee dentaire'],
  dent: ['dentition'],
  nombril: ['cordon ombilical'],
  bain: ['bain'],
  rhume: ['congestion nasale', 'infections respiratoires'],
  nez: ['congestion nasale', 'hygiene nasale'],
  toux: ['tousse'],
  boutons: ['eruptions', 'peau'],
  rougeurs: ['erytheme fessier', 'peau'],
  fesses: ['erytheme fessier'],
  constipe: ['constipation'],
  diarrhee: ['diarrhee', 'gastroenterite'],
  gaz: ['coliques', 'gaz'],
  ventre: ['coliques'],
  vaccin: ['vaccination'],
  vaccins: ['vaccination'],
  poids: ['croissance', 'prise de poids'],
  grandit: ['croissance'],
  jaune: ['jaunisse'],
  suce: ['suce', 'tetine'],
  sucette: ['suce'],
  tetine: ['suce'],
}

/* ------------------------------------------------------------------ */
/* Pages                                                               */
/* ------------------------------------------------------------------ */

// Points de conduite des sommaires et glyphes sans équivalent texte (affichés « � ») : remplacés par « … ».
const clean = (s: string) =>
  s
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/\s*[\uFFFD\uE000-\uF8FF]+\s*/g, ' … ')
    .replace(/(?:\s*\.){4,}\s*/g, ' … ')
    .replace(/\s+/g, ' ')
    .trim()

/** Colonnes d'une page : marges gauches où commencent beaucoup de morceaux de texte. */
const columnBases = (items: RawItem[]): number[] => {
  const count = new Map<number, number>()
  for (const i of items) if (!i[4] && i[0].trim()) count.set(Math.round(i[1]), (count.get(Math.round(i[1])) ?? 0) + 1)
  const xs = [...count.entries()].filter(([, c]) => c >= 3).map(([x]) => x).sort((a, b) => a - b)
  const bases: number[] = []
  for (const x of xs) if (!bases.length || x - bases[bases.length - 1] > 40) bases.push(x)
  return bases.length ? bases : [0]
}
const colOf = (bases: number[], x: number) => Math.max(0, bases.filter((b) => b <= x + 1).length - 1)

const isMark = (s: string) => /^[\s•·▪■◦*:;,.!?»«()–-]*$/.test(s)

/** Lignes d'une page, colonne par colonne : morceaux de même hauteur (y) regroupés de gauche à droite. */
const toLines = (items: RawItem[]): { x: number; y: number; h: number; s: string; c: number }[] => {
  const bases = columnBases(items)
  const its = items.filter((i) => !i[4] && i[0] !== '')
  const out: { x: number; y: number; h: number; s: string; c: number }[] = []
  bases.forEach((_, c) => {
    const col = its.filter((i) => colOf(bases, i[1]) === c).sort((a, b) => b[2] - a[2] || a[1] - b[1])
    const lines: { x: number; y: number; h: number; s: string; c: number }[] = []
    for (const [s, x, y, h] of col) {
      const l = lines.find((l) => Math.abs(l.y - y) < 1.5)
      const hh = isMark(s) ? 0 : h
      if (l) {
        l.s += s
        l.h = Math.max(l.h, hh)
        l.x = Math.min(l.x, x)
      } else lines.push({ x, y, h: hh, s, c })
    }
    out.push(...lines.filter((l) => l.s.trim()).map((l) => ({ ...l, s: clean(l.s) })))
  })
  return out
}

const pageNumberOf = (items: RawItem[], H = 369): number | null => {
  for (const [s, , y, h] of items) {
    const t = s.trim()
    if (/^\d{1,4}$/.test(t) && h <= 11 && (y < 40 || y > H - 40)) return Number(t)
  }
  return null
}

/** Construit le livre consultable à partir des pages extraites. */
export const buildBook = (raw: RawPage[], title = 'Livre'): Book => {
  // Numéros imprimés : décalage le plus fréquent entre numéro du PDF et numéro imprimé.
  const votes = new Map<number, number>()
  raw.forEach((p, i) => {
    const n = pageNumberOf(p.items)
    if (n != null) votes.set(i + 1 - n, (votes.get(i + 1 - n) ?? 0) + 1)
  })
  const offset = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0
  const pages: BookPage[] = raw.map((p, i) => {
    // Onglet de chapitre sur le côté (police moyenne) ; les grandes lettres des pages d'ouverture sont ignorées.
    const side = p.items.filter((it) => it[4] && it[0].trim() && it[3] >= 12 && it[3] <= 16).map((it) => clean(it[0]))
    const lines = toLines(p.items)
    const body = lines.filter((l) => !(/^\d{1,4}$/.test(l.s) && l.h <= 11))
    const big = [...body].sort((a, b) => b.h - a.h)[0]
    const titleLine = big && big.h >= 13 ? big.s : ''
    const n = i + 1 - offset
    return { n: n >= 1 ? n : null, isIndex: isIndexPage(p) || undefined, title: titleLine, chapter: side.filter((s) => s.length > 2).slice(-1)[0] ?? '', text: body.map((l) => l.s).join('\n') }
  })
  return { v: BOOK_VERSION, title, pages, offset, index: parseIndex(raw) }
}

/* ------------------------------------------------------------------ */
/* Index du livre                                                      */
/* ------------------------------------------------------------------ */

const isIndexPage = (p: RawPage) => {
  const side = norm(p.items.filter((i) => i[4]).map((i) => i[0]).join('')).replace(/\s/g, '')
  if (side.includes('index')) return true
  const lines = toLines(p.items)
  return lines.length > 30 && lines.filter((l) => /,\s*\d{1,4}$/.test(l.s)).length / lines.length > 0.45
}

const REFS = /,\s*((?:\d{1,4}(?:\s*[-–]\s*\d{1,4})?\s*,\s*)*\d{1,4}(?:\s*[-–]\s*\d{1,4})?)\s*$/
const splitRefs = (s: string): { label: string; pages: number[]; see: string[] } => {
  const see: string[] = []
  let t = s.replace(/\((?:voir aussi|voir)\s+([^)]+)\)/gi, (_, v: string) => {
    see.push(clean(v))
    return ''
  })
  t = clean(t).replace(/[,;]\s*$/, '')
  const m = t.match(REFS)
  const pages: number[] = []
  if (m) {
    for (const part of m[1].split(',')) {
      const [a, b] = part.split(/[-–]/).map((x) => Number(x.trim()))
      if (!Number.isFinite(a)) continue
      pages.push(a)
      if (Number.isFinite(b) && b > a && b - a < 10) for (let k = a + 1; k <= b; k++) pages.push(k)
    }
    t = t.slice(0, m.index).trim()
  }
  return { label: t.replace(/[,;]\s*$/, ''), pages, see }
}

/** Lit l'index du livre (entrées, sous-entrées « – », renvois « voir »). */
export const parseIndex = (raw: RawPage[]): IndexEntry[] => {
  const out: IndexEntry[] = []
  let cur: IndexEntry | null = null
  let pend: { level: 0 | 1; s: string } | null = null
  const flush = () => {
    if (!pend) return
    const r = splitRefs(pend.s)
    if (pend.level === 0) {
      cur = { term: r.label, pages: r.pages, subs: [], see: r.see }
      if (r.label) out.push(cur)
    } else if (cur && r.label) {
      cur.subs.push({ label: r.label, pages: r.pages })
      cur.see.push(...r.see)
    }
    pend = null
  }
  for (const p of raw) {
    if (!isIndexPage(p)) continue
    const lines = toLines(p.items).filter((l) => !(l.h >= 14 && /^[A-Z]$/.test(l.s)) && !/^\d{1,4}$/.test(l.s) && norm(l.s) !== 'index')
    const bases = columnBases(p.items)
    const cols = bases.map((_, c) => lines.filter((l) => l.c === c))
    for (const c of cols)
      for (const l of c) {
        const ind = l.x - Math.min(...cols[l.c].map((k) => k.x))
        const isSub = /^[–-]\s*/.test(l.s)
        const s = l.s.replace(/^[–-]\s*/, '')
        if (isSub) {
          flush()
          pend = { level: 1, s }
        } else if (ind < 3) {
          flush()
          pend = { level: 0, s }
        } else if (pend) pend.s += ' ' + s // suite d'une ligne coupée
        else pend = { level: 0, s }
      }
  }
  flush()
  return out
}

/* ------------------------------------------------------------------ */
/* Recherche                                                           */
/* ------------------------------------------------------------------ */

export interface Searcher {
  book: Book
  /** Mots normalisés par page. */
  toks: string[][]
  titleToks: string[][]
  vocab: Map<string, Map<number, number>>
  byPrinted: Map<number, number>
  /** Pages de sommaire (lignes « titre … page ») : moins bien classées que le texte. */
  toc: boolean[]
}

export const makeSearcher = (book: Book): Searcher => {
  const toks = book.pages.map((p) => words(p.text))
  const titleToks = book.pages.map((p) => words(p.title + ' ' + p.chapter))
  const vocab = new Map<string, Map<number, number>>()
  toks.forEach((ts, i) => {
    for (const t of ts) {
      let m = vocab.get(t)
      if (!m) vocab.set(t, (m = new Map()))
      m.set(i, (m.get(i) ?? 0) + 1)
    }
  })
  const byPrinted = new Map<number, number>()
  book.pages.forEach((p, i) => p.n != null && byPrinted.set(p.n, i))
  const toc = book.pages.map((p) => {
    const ls = p.text.split('\n')
    return ls.length > 4 && ls.filter((l) => /…\s*\d{1,4}$/.test(l)).length / ls.length > 0.4
  })
  return { book, toks, titleToks, vocab, byPrinted, toc }
}

export interface Hit {
  /** Position de la page dans le PDF (0 = première). */
  at: number
  n: number | null
  title: string
  chapter: string
  snippet: string
  fromIndex: boolean
  score: number
}
export interface IndexHit {
  entry: IndexEntry
  score: number
}
export interface Result {
  terms: string[]
  extra: string[]
  stems: string[]
  index: IndexHit[]
  hits: Hit[]
}

const indexEntryTokens = (e: IndexEntry) => words(e.term)

/** Recherche une question dans le livre : entrées d'index, puis passages classés. */
export const search = (S: Searcher, q: string, limit = 8): Result => {
  const terms = [...new Set(words(q))]
  const extra = [...new Set(terms.flatMap((t) => SYNONYMS[t] ?? []).flatMap((s) => words(s)))].filter((x) => !terms.includes(x))
  // Index : entrées dont le terme principal contient un mot de la question.
  const qStems = terms.map(stem)
  const indexHits: IndexHit[] = []
  for (const e of S.book.index) {
    const et = indexEntryTokens(e)
    if (!et.length) continue
    const hit = qStems.filter((st) => et.some((t) => matches(t, st))).length
    const syn = extra.map(stem).filter((st) => et.some((t) => matches(t, st))).length
    if (!hit && !syn) continue
    const score = hit * 2 + syn + (hit && hit === qStems.length ? 2 : 0) - et.length * 0.1
    indexHits.push({ entry: e, score })
  }
  indexHits.sort((a, b) => b.score - a.score)
  const topIndex = indexHits.filter((h) => h.score >= (indexHits[0]?.score ?? 0) - 1).slice(0, 3)
  // Renvois « voir » des entrées trouvées : cherchés comme synonymes.
  const see = topIndex.flatMap((h) => h.entry.see).flatMap((s) => words(s))
  const allExtra = [...new Set([...extra, ...see])].filter((x) => !terms.includes(x))
  const stems = [...new Set([...qStems, ...allExtra.map(stem)])]
  // Pages citées par l'index trouvé.
  const idxPages = new Set<number>()
  for (const h of topIndex) for (const n of [...h.entry.pages, ...h.entry.subs.flatMap((s) => s.pages)]) {
    const at = S.byPrinted.get(n)
    if (at != null) idxPages.add(at)
  }
  // Score de chaque page (BM25 simplifié sur les racines).
  const N = S.book.pages.length
  const score = new Map<number, number>()
  const weightOf = (st: string) => (qStems.includes(st) ? 1 : 0.5)
  for (const st of stems) {
    const tf = new Map<number, number>()
    for (const [tok, m] of S.vocab) if (matches(tok, st)) for (const [i, c] of m) tf.set(i, (tf.get(i) ?? 0) + c)
    if (!tf.size) continue
    const idf = Math.log(1 + (N - tf.size + 0.5) / (tf.size + 0.5))
    for (const [i, c] of tf) {
      const inTitle = S.titleToks[i].some((t) => matches(t, st)) ? 2.5 : 1
      score.set(i, (score.get(i) ?? 0) + weightOf(st) * idf * ((c * 2.2) / (c + 1.2)) * inTitle)
    }
  }
  // Bonus : pages couvrant plusieurs mots de la question, pages citées par l'index.
  for (const [i, v] of score) {
    const cover = qStems.filter((st) => S.toks[i].some((t) => matches(t, st))).length
    score.set(i, v * (1 + 0.6 * Math.max(0, cover - 1)) * (S.toc[i] ? 0.35 : 1) + (idxPages.has(i) ? 4 : 0))
  }
  for (const i of idxPages) if (!score.has(i)) score.set(i, 4)
  const isIndex = (i: number) => !!S.book.pages[i].isIndex
  const hits = [...score.entries()]
    .filter(([i]) => !isIndex(i))
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([i, sc]) => {
      const p = S.book.pages[i]
      return { at: i, n: p.n, title: p.title, chapter: p.chapter, snippet: snippetOf(p.text, stems), fromIndex: idxPages.has(i), score: sc }
    })
  return { terms, extra: allExtra, stems, index: topIndex, hits }
}

/** Extrait d'environ 200 caractères autour de la zone la plus dense en mots cherchés. */
export const snippetOf = (text: string, stems: string[], len = 200): string => {
  const flat = text.replace(/\s+/g, ' ')
  const re = /[A-Za-zÀ-ÿœŒæÆ0-9'’-]+/g
  const pos: number[] = []
  let m: RegExpExecArray | null
  while ((m = re.exec(flat))) {
    const w = norm(m[0]).replace(/^[a-z]'/, '')
    if (stems.some((st) => matches(w, st))) pos.push(m.index)
  }
  if (!pos.length) return flat.slice(0, len) + (flat.length > len ? '…' : '')
  let best = pos[0]
  let bestN = 0
  for (const p of pos) {
    const n = pos.filter((q) => q >= p && q < p + len * 0.8).length
    if (n > bestN) [best, bestN] = [p, n]
  }
  let a = Math.max(0, best - 50)
  const sp = flat.lastIndexOf(' ', a)
  if (a > 0 && sp > 0) a = sp + 1
  let b = Math.min(flat.length, a + len)
  const sp2 = flat.indexOf(' ', b)
  if (b < flat.length && sp2 > 0) b = sp2
  return (a > 0 ? '…' : '') + flat.slice(a, b).trim() + (b < flat.length ? '…' : '')
}

/** Découpe un texte en morceaux { t, hit } pour surligner les mots cherchés. */
export const highlight = (text: string, stems: string[]): { t: string; hit: boolean }[] => {
  const parts: { t: string; hit: boolean }[] = []
  const re = /([A-Za-zÀ-ÿœŒæÆ0-9'’-]+)|([^A-Za-zÀ-ÿœŒæÆ0-9'’-]+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    const w = m[1] ? norm(m[1]).replace(/^[a-z]'/, '') : ''
    const hit = !!m[1] && !STOP.has(w) && stems.some((st) => matches(w, st))
    const last = parts[parts.length - 1]
    if (last && last.hit === hit) last.t += m[0]
    else parts.push({ t: m[0], hit })
  }
  return parts
}

/* ------------------------------------------------------------------ */
/* Questions proposées selon l'âge                                     */
/* ------------------------------------------------------------------ */

export const suggestions = (ageDays: number | null): { label: string; q: string }[] => {
  const d = ageDays ?? 30
  if (d < 90)
    return [
      { label: 'Pleurs du soir', q: 'pleurs coliques soir' },
      { label: 'Régurgitations', q: 'régurgitations' },
      { label: 'Selles normales ?', q: 'selles bébé allaité couleur' },
      { label: 'Sommeil', q: 'sommeil nouveau-né' },
      { label: 'Rot', q: 'faire roter' },
      { label: 'Quantité de lait', q: 'quantité lait boire biberon' },
      { label: 'Cordon ombilical', q: 'cordon ombilical soins' },
      { label: 'Fièvre', q: 'fièvre température' },
    ]
  if (d < 365)
    return [
      { label: 'Aliments solides', q: 'introduction aliments purées' },
      { label: 'Dents', q: 'poussée dentaire dents' },
      { label: 'Sommeil', q: 'sommeil nuit réveils' },
      { label: 'Vaccins', q: 'vaccination' },
      { label: 'Fièvre', q: 'fièvre température' },
      { label: 'Développement', q: 'développement moteur' },
    ]
  return [
    { label: 'Repas', q: 'repas alimentation enfant' },
    { label: 'Langage', q: 'langage mots' },
    { label: 'Propreté', q: 'propreté pot' },
    { label: 'Colères', q: 'colère crise' },
    { label: 'Sommeil', q: 'sommeil routine' },
  ]
}
