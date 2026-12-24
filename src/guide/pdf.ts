// Lecture du PDF avec pdf.js (chargé seulement quand on ouvre le Guide).
import type { RawItem, RawPage } from './engine'

type PdfDoc = import('pdfjs-dist/types/src/display/api').PDFDocumentProxy

let lib: Promise<typeof import('pdfjs-dist/legacy/build/pdf.mjs')> | null = null
const pdfjs = () =>
  (lib ??= Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]).then(([m, w]) => {
    m.GlobalWorkerOptions.workerSrc = w.default
    return m
  }))

export const openPdf = async (data: ArrayBuffer): Promise<PdfDoc> => {
  const m = await pdfjs()
  // pdf.js garde le tableau : on lui passe une copie pour conserver l'original (stocké sur le téléphone).
  return m.getDocument({ data: new Uint8Array(data.slice(0)), isEvalSupported: false }).promise
}

/** Morceaux de texte positionnés de chaque page, avec progression. */
export const extractPages = async (doc: PdfDoc, onProgress?: (done: number, total: number) => void): Promise<RawPage[]> => {
  const out: RawPage[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const pg = await doc.getPage(i)
    const tc = await pg.getTextContent()
    const items: RawItem[] = []
    for (const t of tc.items) {
      if (!('str' in t)) continue
      const tr = t.transform as number[]
      items.push([t.str, Math.round(tr[4] * 10) / 10, Math.round(tr[5] * 10) / 10, Math.round(Math.hypot(tr[2], tr[3]) * 10) / 10, Math.abs(tr[1]) > 0.01 ? 1 : 0])
    }
    out.push({ items })
    pg.cleanup()
    if (i % 10 === 0 || i === doc.numPages) onProgress?.(i, doc.numPages)
  }
  return out
}

/** Dessine la page (1 = première) dans le canevas, à la largeur demandée en pixels CSS. */
export const renderPage = async (doc: PdfDoc, num: number, canvas: HTMLCanvasElement, cssWidth: number) => {
  const pg = await doc.getPage(num)
  const base = pg.getViewport({ scale: 1 })
  const dpr = Math.min(3, window.devicePixelRatio || 1)
  const vp = pg.getViewport({ scale: (cssWidth / base.width) * dpr })
  canvas.width = Math.floor(vp.width)
  canvas.height = Math.floor(vp.height)
  canvas.style.width = `${cssWidth}px`
  canvas.style.height = `${Math.floor(vp.height / dpr)}px`
  const task = pg.render({ canvasContext: canvas.getContext('2d')!, viewport: vp })
  await task.promise
  return task
}

/** Largeur CSS pour que la page tienne entière dans la boîte (largeur × hauteur). */
export const fitWidth = async (doc: PdfDoc, num: number, boxW: number, boxH: number): Promise<number> => {
  const pg = await doc.getPage(num)
  const v = pg.getViewport({ scale: 1 })
  return Math.floor(Math.min(boxW, (boxH * v.width) / v.height))
}

export interface PageLink { left: number; top: number; width: number; height: number; to: number /* index de page, 0 = première */ }

/** Liens internes de la page (sommaire, renvois « voir page… »), en pixels CSS pour une page affichée à `cssWidth`. */
export const pageLinks = async (doc: PdfDoc, num: number, cssWidth: number): Promise<PageLink[]> => {
  const pg = await doc.getPage(num)
  const base = pg.getViewport({ scale: 1 })
  const vp = pg.getViewport({ scale: cssWidth / base.width })
  const out: PageLink[] = []
  for (const a of await pg.getAnnotations()) {
    if (a.subtype !== 'Link' || !a.dest) continue
    try {
      const dest = typeof a.dest === 'string' ? await doc.getDestination(a.dest) : a.dest
      const ref = dest?.[0]
      if (ref == null) continue
      const to = typeof ref === 'number' ? ref : await doc.getPageIndex(ref)
      const [x1, y1, x2, y2] = vp.convertToViewportRectangle(a.rect)
      out.push({ left: Math.min(x1, x2), top: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1), to })
    } catch {
      /* lien illisible : ignoré */
    }
  }
  return out
}

/** Page du sommaire (index, 0 = première) : la première des 40 premières pages riche en liens internes. */
let tocCache: Promise<number | null> | null = null
export const findToc = (doc: PdfDoc): Promise<number | null> =>
  (tocCache ??= (async () => {
    for (let i = 1; i <= Math.min(40, doc.numPages); i++) {
      const an = await (await doc.getPage(i)).getAnnotations()
      if (an.filter((a) => a.subtype === 'Link' && a.dest).length >= 15) return i - 1
    }
    return null
  })())

export type { PdfDoc }
