import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ageDays } from '../model'
import { dictate } from '../speech'
import type { State } from '../store'
import { Book, BOOK_VERSION, buildBook, highlight, makeSearcher, Result, search, Searcher, suggestions } from './engine'
import { extractPages, findToc, openPdf, PageLink, pageLinks, PdfDoc, renderPage } from './pdf'
import { kvDel, kvGet, kvSet } from './storage'
import { aiKey, AiError, aiModel, AI_MODELS, askAi, claudeAppText, excerpts, sendToClaudeApp } from './ai'
import { Wave } from '../components/Wave'

// Retour Android : ferme la page ouverte avant de quitter l'onglet.
export const guideBack: { current: () => boolean } = { current: () => false }

let docCache: Promise<PdfDoc> | null = null
const getDoc = () =>
  (docCache ??= kvGet<ArrayBuffer>('pdf').then((buf) => {
    if (!buf) throw new Error('Livre introuvable sur ce téléphone')
    return openPdf(buf)
  }))

type Phase = { k: 'load' } | { k: 'empty'; error?: string } | { k: 'import'; done: number; total: number } | { k: 'ready'; book: Book }

export function Guide({ s }: { s: State }) {
  const [phase, setPhase] = useState<Phase>({ k: 'load' })
  useEffect(() => {
    void (async () => {
      try {
        const b = await kvGet<Book>('book')
        if (!b) return setPhase({ k: 'empty' })
        if ((b.v ?? 1) >= BOOK_VERSION) return setPhase({ k: 'ready', book: b })
        // Livre lu par une version précédente : relu depuis le PDF gardé sur le téléphone.
        const buf = await kvGet<ArrayBuffer>('pdf')
        if (!buf) return setPhase({ k: 'ready', book: b })
        setPhase({ k: 'import', done: 0, total: 0 })
        const doc = await openPdf(buf)
        const raw = await extractPages(doc, (done, total) => setPhase({ k: 'import', done, total }))
        const book = buildBook(raw, b.title)
        await kvSet('book', book)
        docCache = Promise.resolve(doc)
        setPhase({ k: 'ready', book })
      } catch {
        setPhase({ k: 'empty' })
      }
    })()
  }, [])

  const importFile = async (file: File) => {
    try {
      setPhase({ k: 'import', done: 0, total: 0 })
      const buf = await file.arrayBuffer()
      const doc = await openPdf(buf)
      const raw = await extractPages(doc, (done, total) => setPhase({ k: 'import', done, total }))
      const book = buildBook(raw, file.name.replace(/\.pdf$/i, ''))
      if (book.pages.filter((p) => p.text.length > 40).length < 5) throw new Error('Ce PDF ne contient pas de texte lisible.')
      await kvSet('pdf', buf)
      await kvSet('book', book)
      docCache = Promise.resolve(doc)
      setPhase({ k: 'ready', book })
    } catch (e) {
      setPhase({ k: 'empty', error: e instanceof Error ? e.message : String(e) })
    }
  }
  const remove = async () => {
    if (!confirm('Retirer le livre de ce téléphone ? Tu pourras le réimporter.')) return
    await kvDel('pdf')
    await kvDel('book')
    docCache = null
    setPhase({ k: 'empty' })
  }

  if (phase.k === 'ready') return <Reader s={s} book={phase.book} onRemove={remove} />
  return (
    <div className="page guide">
      <div className="topbar">
        <div>
          <h1>Guide</h1>
          <div className="sub">Mieux vivre avec notre enfant</div>
        </div>
      </div>
      {phase.k === 'load' && <div className="muted">Ouverture…</div>}
      {phase.k === 'empty' && (
        <div className="card g-import">
          <svg className="g-book" viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 19.5V4.5M8 7h8"/></svg>
          <b>Importer le livre</b>
          <p className="muted">Choisis le PDF dans les fichiers du téléphone. Il reste sur ce téléphone : rien n'est envoyé.</p>
          <label className="btn primary g-pick">
            Choisir le PDF
            <input type="file" accept="application/pdf,.pdf" hidden onChange={(e) => e.target.files?.[0] && void importFile(e.target.files[0])} />
          </label>
          {phase.error && <p className="g-err">{phase.error}</p>}
        </div>
      )}
      {phase.k === 'import' && (
        <div className="card">
          <div className="g-lbl">Import en cours</div>
          <div className="g-bar"><i style={{ width: `${phase.total ? (phase.done / phase.total) * 100 : 3}%` }} /></div>
          <div className="muted g-sm">{phase.total ? `Lecture des pages · ${phase.done} / ${phase.total}` : 'Ouverture du PDF…'}</div>
        </div>
      )}
    </div>
  )
}

function Reader({ s, book, onRemove }: { s: State; book: Book; onRemove: () => void }) {
  const S: Searcher = useMemo(() => makeSearcher(book), [book])
  const [q, setQ] = useState('')
  const [res, setRes] = useState<Result | null>(null)
  const [view, setView] = useState<number | null>(null) // page ouverte (position dans le PDF)
  const [rec, setRec] = useState(false)
  const [more, setMore] = useState<string | null>(null) // entrée d'index dépliée
  const [ai, setAi] = useState<{ q: string; text: string; err?: string; busy: boolean } | null>(null)
  const aiStop = useRef<AbortController | null>(null)
  const [sentTo, setSentTo] = useState<{ q: string; how: 'shared' | 'opened' | 'copied' } | null>(null)
  const toClaude = async () => {
    if (!res || !q.trim()) return
    const question = q.trim()
    const how = await sendToClaudeApp(claudeAppText(question, excerpts(book, res), ageDays(s.settings.birthDate, new Date())))
    setSentTo({ q: question, how })
  }
  useEffect(() => () => aiStop.current?.abort(), [])
  const ask = async () => {
    if (!res || !q.trim()) return
    aiStop.current?.abort()
    const ctl = new AbortController()
    aiStop.current = ctl
    const question = q.trim()
    setAi({ q: question, text: '', busy: true })
    try {
      const text = await askAi({
        question,
        passages: excerpts(book, res),
        ageDays: ageDays(s.settings.birthDate, new Date()),
        onText: (t) => setAi((a) => (a && a.q === question ? { ...a, text: t } : a)),
        signal: ctl.signal,
      })
      setAi((a) => (a && a.q === question ? { ...a, text, busy: false } : a))
    } catch (e) {
      const err = e instanceof AiError ? e.message : 'Erreur inattendue.'
      setAi((a) => (a && a.q === question ? { ...a, err, busy: false } : a))
    }
  }
  /** « (p. 412) » devient un lien vers la page du livre. */
  const withPages = (t: string) =>
    t.split(/(p\. ?\d{1,3})/g).map((part, i) => {
      const m = /^p\. ?(\d{1,3})$/.exec(part)
      return m && S.byPrinted.has(Number(m[1])) ? (
        <button key={i} className="g-pg" onClick={() => openPrinted(Number(m[1]))}>{part}</button>
      ) : (
        <span key={i}>{part}</span>
      )
    })
  const run = (text: string) => {
    setQ(text)
    setRes(text.trim() ? search(S, text) : null)
  }
  guideBack.current = () => {
    if (view != null) {
      setView(null)
      return true
    }
    return false
  }
  useEffect(() => () => void (guideBack.current = () => false), [])

  const openPrinted = (n: number) => {
    const at = S.byPrinted.get(n)
    if (at != null) setView(at)
  }
  if (view != null) return <Viewer book={book} at={view} onAt={(n) => { localStorage.setItem('alibaby.guideLast', String(n)); setView(n) }} onClose={() => setView(null)} />

  const age = ageDays(s.settings.birthDate, new Date())
  const sugg = suggestions(age)
  const printed = book.pages.filter((p) => p.n != null).length
  return (
    <div className="page guide">
      <div className="topbar">
        <div>
          <h1>Guide</h1>
          <div className="sub">{printed} pages · hors ligne</div>
        </div>
      </div>
      <form
        className="g-search"
        onSubmit={(e) => {
          e.preventDefault()
          run(q)
        }}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
        <input value={q} onChange={(e) => run(e.target.value)} placeholder="Pose ta question…" enterKeyHint="search" aria-label="Question" />
        {q && (
          <button type="button" className="g-x" aria-label="Effacer" onClick={() => run('')}>
            ×
          </button>
        )}
        <button
          type="button"
          className={`g-mic${rec ? ' on' : ''}`}
          aria-label="Dicter la question"
          onClick={async () => {
            setRec(true)
            try {
              const said = await dictate()
              if (said) run(said)
            } finally {
              setRec(false)
            }
          }}
        >
          <Wave />
        </button>
      </form>
      {res && (
        <>
          <div className="muted g-sm g-meta">
            {res.hits.length} passage{res.hits.length > 1 ? 's' : ''}
            {res.extra.length > 0 && (
              <>
                {' '}· aussi cherché : <b>{res.extra.slice(0, 4).join(', ')}</b>
              </>
            )}
          </div>
          {q.trim().length > 2 && (
            <div className="g-ai">
              {!ai || ai.q !== q.trim() ? (
                <div className="g-asks">
                  <button className="btn g-ask primary" onClick={() => void toClaude()}>
                    Demander dans Claude <small>abonnement</small>
                  </button>
                  {aiKey() && (
                    <button className="btn g-ask" onClick={() => void ask()}>
                      Réponse ici <small>{AI_MODELS.find((m) => m.id === aiModel())?.label} · API</small>
                    </button>
                  )}
                  {sentTo?.q === q.trim() && (
                    <div className="muted g-sm">
                      {sentTo.how === 'shared' ? 'Question et pages du livre copiées. Choisis Claude dans le menu ; sinon ouvre Claude et colle.' : sentTo.how === 'opened' ? 'Question et pages du livre copiées : colle-les dans Claude.' : 'Copié : ouvre l’appli Claude et colle.'}
                    </div>
                  )}
                </div>
              ) : (
                <div className="g-ans">
                  <div className="g-lbl">Réponse de l’IA, d’après le livre{ai.busy && ' …'}</div>
                  {ai.err ? <div className="note err">{ai.err}</div> : <div className="g-ans-t">{ai.text ? withPages(ai.text) : <span className="muted">Lecture des passages…</span>}</div>}
                  {!ai.busy && !ai.err && <div className="muted g-sm">Rédigé par une IA à partir des pages citées : vérifie dans le livre. En cas de doute, Info-Santé 811.</div>}
                  {ai.busy && <button className="btn ghost" onClick={() => aiStop.current?.abort()}>Arrêter</button>}
                </div>
              )}
            </div>
          )}
          {res.index.length > 0 && (
            <div className="g-idx">
              <div className="g-lbl">Dans l'index du livre</div>
              {res.index.map(({ entry }) => (
                <div key={entry.term} className="g-ie">
                  <div className="g-term">
                    <b>{entry.term}</b>
                    {entry.pages.map((n) => (
                      <button key={n} className="g-pg" onClick={() => openPrinted(n)}>p. {n}</button>
                    ))}
                  </div>
                  {(more === entry.term ? entry.subs : entry.subs.slice(0, 4)).map((sub) => (
                    <div key={sub.label} className="g-sub">
                      <span>– {sub.label}</span>
                      {sub.pages.map((n) => (
                        <button key={n} className="g-pg" onClick={() => openPrinted(n)}>p. {n}</button>
                      ))}
                    </div>
                  ))}
                  {entry.subs.length > 4 && more !== entry.term && (
                    <button className="g-more" onClick={() => setMore(entry.term)}>+ {entry.subs.length - 4} autres</button>
                  )}
                  {entry.see.length > 0 && (
                    <div className="g-sub muted">
                      voir aussi :
                      {entry.see.map((v) => (
                        <button key={v} className="g-see" onClick={() => run(v)}>{v}</button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          {res.hits.length > 0 && <div className="g-lbl g-pad">Passages dans le texte</div>}
          {res.hits.map((h) => (
            <button key={h.at} className="g-res" onClick={() => setView(h.at)}>
              <div className="g-rh">
                <span className="g-pgb">{h.n != null ? `p. ${h.n}` : `page ${h.at + 1}`}</span>
                <span className="g-ch">{[h.chapter, h.title].filter(Boolean).join(' · ')}</span>
                {h.fromIndex && <span className="g-star">★ index</span>}
              </div>
              <div className="g-tx">
                {highlight(h.snippet, res.stems).map((p, i) => (p.hit ? <mark key={i}>{p.t}</mark> : <span key={i}>{p.t}</span>))}
              </div>
            </button>
          ))}
          {!res.hits.length && !res.index.length && <div className="muted g-pad">Rien trouvé dans le livre. Essaie d'autres mots.</div>}
        </>
      )}
      <div className="g-lbl g-pad">Questions proposées{age != null ? ` · ${age < 60 ? `${Math.floor(age / 7)} semaines` : `${Math.floor(age / 30.4)} mois`}` : ''}</div>
      <div className="g-chips">
        {sugg.map((x) => (
          <button key={x.label} onClick={() => run(x.q)}>{x.label}</button>
        ))}
      </div>
      <Cover book={book} onOpen={setView} />
      <button className="g-remove muted" onClick={onRemove}>Retirer le livre de ce téléphone</button>
    </div>
  )
}


/** Couverture cliquable : ouvre le livre à la première page, pour le feuilleter sans question. */
function Cover({ book, onOpen }: { book: Book; onOpen: (at: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const last = Number(localStorage.getItem('alibaby.guideLast') ?? '')
  const lastPage = Number.isFinite(last) && last > 0 ? book.pages[last] : null
  useEffect(() => {
    let dead = false
    void (async () => {
      try {
        const doc = await getDoc()
        if (!dead && canvas.current) await renderPage(doc, 1, canvas.current, 92)
      } catch {
        /* couverture indisponible : le bouton reste utilisable */
      }
    })()
    return () => void (dead = true)
  }, [])
  return (
    <div className="g-cover">
      <button className="g-cover-btn" onClick={() => onOpen(0)} aria-label="Feuilleter le guide depuis la couverture">
        <canvas ref={canvas} />
        <span>
          <b>Feuilleter le guide</b>
          <small>Depuis la couverture · ‹ › pour tourner les pages</small>
        </span>
      </button>
      {lastPage && (
        <button className="g-cover-last" onClick={() => onOpen(last)}>
          Reprendre {lastPage.n != null ? `p. ${lastPage.n}` : 'la lecture'} ›
        </button>
      )}
    </div>
  )
}

const MAX_ZOOM = 4
const GAP = 8

/** Une page du livre, dessinée quand elle est proche de l'écran ; l'ancien rendu reste affiché pendant le nouveau. */
function PageCanvas({ i, w, onLink, book }: { i: number; w: number; onLink: (to: number) => void; book: Book }) {
  const holder = useRef<HTMLDivElement>(null)
  const [links, setLinks] = useState<PageLink[]>([])
  useEffect(() => {
    let dead = false
    const t = setTimeout(() => {
      void (async () => {
        const doc = await getDoc()
        if (dead) return
        const cv = document.createElement('canvas')
        await renderPage(doc, i + 1, cv, w)
        if (dead || !holder.current) return
        cv.style.width = '100%'
        cv.style.height = '100%'
        holder.current.replaceChildren(cv)
        const ls = await pageLinks(doc, i + 1, w)
        if (!dead) setLinks(ls)
      })().catch(() => {})
    }, 60)
    return () => {
      dead = true
      clearTimeout(t)
    }
  }, [i, w])
  return (
    <>
      <div ref={holder} className="g-pc" />
      {links.map((l, k) => (
        <button key={k} className="g-link" style={{ left: `${(l.left / w) * 100}%`, top: `${(l.top / w) * 100}cqw`, width: `${(l.width / w) * 100}%`, height: `${(l.height / w) * 100}cqw` }} aria-label={`Aller à la page ${book.pages[l.to]?.n ?? l.to + 1}`} onClick={() => onLink(l.to)} />
      ))}
    </>
  )
}

/** Lecteur : pages à la suite, défilement vertical ; pincer pour zoomer ; double appui = une colonne à la largeur de l'écran. */
function Viewer({ book, at, onAt, onClose }: { book: Book; at: number; onAt: (at: number) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const portrait = () => window.innerHeight > window.innerWidth
  const [land, setLand] = useState(() => !portrait())
  const [bw0, setBw] = useState(0)
  const [bh, setBh] = useState(0)
  const [ratio, setRatio] = useState(0)
  const [zoom, setZoom] = useState(1)
  const [range, setRange] = useState<[number, number]>([at, at + 1])
  const [cur, setCur] = useState(at)
  const [toc, setToc] = useState<number | null>(null)
  const n = book.pages.length
  // En paysage, la page tient entière en hauteur : un glissement = une page.
  const bw = land && ratio && bh ? Math.min(bw0, Math.floor((bh - 6) / ratio)) : bw0
  const pw = bw * zoom
  const ph = pw * ratio
  const step = ratio ? ph + GAP : 0
  useEffect(() => {
    void getDoc()
      .then(async (doc) => {
        const v = (await doc.getPage(Math.min(doc.numPages, at + 1))).getViewport({ scale: 1 })
        setRatio(v.height / v.width)
        setToc(await findToc(doc))
      })
      .catch(() => {})
  }, [])
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    let wasLand = !portrait()
    const on = () => {
      const l = !portrait()
      if (l !== wasLand) setZoom(1) // en tournant le téléphone : page à la largeur de l'écran
      wasLand = l
      setLand(l)
      // En paysage, la page est un peu plus étroite que l'écran : marges pour les boutons, rien de rogné.
      setBw(l ? Math.round(el.clientWidth * 0.86) : el.clientWidth)
      setBh(el.clientHeight)
    }
    on()
    const ro = new ResizeObserver(on)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    document.documentElement.classList.toggle('guide-fs', land)
    return () => document.documentElement.classList.remove('guide-fs')
  }, [land])
  // Page visible → pages à dessiner, page courante remontée au parent (Reprendre p. X).
  const reported = useRef(at)
  const onScroll = () => {
    const el = box.current
    if (!el || !step || !placed.current) return
    const first = Math.max(0, Math.floor(el.scrollTop / step) - 1)
    const last = Math.min(n - 1, Math.floor((el.scrollTop + el.clientHeight) / step) + 1)
    setRange((r) => (r[0] === first && r[1] === last ? r : [first, last]))
    const c = Math.min(n - 1, Math.max(0, Math.floor((el.scrollTop + el.clientHeight * 0.3) / step)))
    setCur(c)
    if (c !== reported.current) {
      reported.current = c
      onAt(c)
    }
  }
  // Tourne-page (zoom 1) : chaque glissement va à l'arrêt suivant ou précédent.
  // Arrêts : haut de chaque page, et bas de page quand elle est plus haute que l'écran.
  const pager = zoom <= 1.05
  const flip = (dir: 1 | -1) => {
    const el = box.current
    if (!el || !step) return
    const H = el.clientHeight
    const stops: number[] = []
    const k = Math.floor(el.scrollTop / step)
    for (let i = Math.max(0, k - 1); i <= Math.min(n - 1, k + 2); i++) {
      const top = i * step
      stops.push(top)
      if (ph > H + 4) {
        for (let y = top + H * 0.85; y < top + ph - H; y += H * 0.85) stops.push(Math.round(y))
        stops.push(Math.round(top + ph - H))
      }
    }
    const t = el.scrollTop
    const next = dir > 0 ? stops.find((y) => y > t + 4) : [...stops].reverse().find((y) => y < t - 4)
    if (next != null) el.scrollTo({ top: Math.max(0, next), behavior: 'smooth' })
  }
  const wheelT = useRef(0)
  const onWheel = (e: React.WheelEvent) => {
    if (!pager || Math.abs(e.deltaY) < 8) return
    const now = Date.now()
    if (now - wheelT.current < 450) return
    wheelT.current = now
    flip(e.deltaY > 0 ? 1 : -1)
  }
  const goPage = (i: number) => {
    const el = box.current
    if (!el || !step) return
    el.scrollTo({ top: i * step, left: 0 })
    reported.current = i
    onAt(i)
  }
  // Ouverture et sauts demandés de l'extérieur (lien, sommaire) : on se place sur la page.
  const placed = useRef(false)
  // Rotation / redimensionnement : on reste sur la même page.
  const curRef = useRef(at)
  curRef.current = cur
  const lastBw = useRef(0)
  useLayoutEffect(() => {
    if (!placed.current || !step || lastBw.current === bw) return
    lastBw.current = bw
    box.current?.scrollTo({ top: curRef.current * step, left: 0 })
  }, [bw])
  useLayoutEffect(() => {
    if (!step) return
    if (!placed.current) {
      lastBw.current = bw
      placed.current = true
      box.current?.scrollTo({ top: at * step })
      onScroll()
    } else if (at !== reported.current) goPage(at)
  }, [at, step > 0])
  // Zoom : garder le point sous les doigts au même endroit.
  // Le point sous les doigts est repéré par (page, position dans la page) : l'écart fixe entre pages ne le décale pas.
  const pending = useRef<{ x: number; y: number; cx: number; pi: number; f: number; k: number } | null>(null)
  useLayoutEffect(() => {
    const p = pending.current
    const el = box.current
    if (!p || !el) return
    pending.current = null
    el.scrollLeft = p.cx * p.k - p.x
    el.scrollTop = p.pi * step + p.f * ph - p.y
    onScroll()
  }, [zoom])
  const zoomTo = (z: number, x: number, y: number, left?: number) => {
    const el = box.current
    if (!el) return
    const nz = Math.min(MAX_ZOOM, Math.max(1, z))
    const cy = el.scrollTop + y
    const pi = Math.max(0, Math.floor(cy / step))
    const f = Math.min(1, (cy - pi * step) / ph)
    pending.current = { x: left == null ? x : 0, y, cx: left == null ? el.scrollLeft + x : left / (nz / zoom), pi, f, k: nz / zoom }
    setZoom(nz)
  }
  const colZoom = land ? 2.1 : 2.05
  const doubleTap = (x: number, y: number) => {
    const el = box.current
    if (!el) return
    if (zoom > 1.05) return zoomTo(1, x, y)
    const right = el.scrollLeft + x > pw / 2
    const nz = colZoom
    zoomTo(nz, x, y, right ? bw * nz - el.clientWidth : 0)
  }
  // Gestes : deux doigts = zoom (aperçu fluide pendant le geste) ; double appui.
  const pinch = useRef<{ d: number; x: number; y: number; s: number } | null>(null)
  const tap = useRef<{ x: number; y: number; t: number; moved: boolean; last: number; lx: number; ly: number }>({ x: 0, y: 0, t: 0, moved: false, last: 0, lx: 0, ly: 0 })
  const rel = (t: React.Touch) => {
    const r = box.current!.getBoundingClientRect()
    return { x: t.clientX - r.left, y: t.clientY - r.top }
  }
  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const a = rel(e.touches[0])
      const b = rel(e.touches[1])
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, s: 1 }
      const el = box.current!
      if (strip.current) strip.current.style.transformOrigin = `${el.scrollLeft + pinch.current.x}px ${el.scrollTop + pinch.current.y}px`
      tap.current.moved = true
    } else if (e.touches.length === 1) {
      const p = rel(e.touches[0])
      Object.assign(tap.current, { x: p.x, y: p.y, t: Date.now(), moved: false })
    }
  }
  const onTouchMove = (e: React.TouchEvent) => {
    const pc = pinch.current
    if (pc && e.touches.length === 2) {
      const a = rel(e.touches[0])
      const b = rel(e.touches[1])
      pc.s = Math.min(MAX_ZOOM / zoom, Math.max(1 / zoom, Math.hypot(a.x - b.x, a.y - b.y) / pc.d))
      if (strip.current) strip.current.style.transform = `scale(${pc.s})`
    } else if (e.touches.length === 1) {
      const p = rel(e.touches[0])
      if (Math.hypot(p.x - tap.current.x, p.y - tap.current.y) > 12) tap.current.moved = true
    }
  }
  const onTouchEnd = (e: React.TouchEvent) => {
    const pc = pinch.current
    if (pc && e.touches.length < 2) {
      pinch.current = null
      if (strip.current) strip.current.style.transform = ''
      if (Math.abs(pc.s - 1) > 0.02) zoomTo(zoom * pc.s, pc.x, pc.y)
      return
    }
    if (!e.touches.length && pager && tap.current.moved) {
      const end = rel(e.changedTouches[0])
      const dy = end.y - tap.current.y
      const dx = end.x - tap.current.x
      if (Math.abs(dy) > 25 && Math.abs(dy) > Math.abs(dx)) flip(dy < 0 ? 1 : -1)
      return
    }
    if (e.touches.length || tap.current.moved || Date.now() - tap.current.t > 300) return
    const tp = tap.current
    if (Date.now() - tp.last < 320 && Math.hypot(tp.x - tp.lx, tp.y - tp.ly) < 40) {
      tp.last = 0
      e.preventDefault()
      doubleTap(tp.x, tp.y)
    } else Object.assign(tp, { last: Date.now(), lx: tp.x, ly: tp.y })
  }
  const goToc = () => toc != null && goPage(toc)
  const label = (i: number) => (book.pages[i]?.n != null ? `p. ${book.pages[i].n}` : `page ${i + 1}`)
  const p = book.pages[cur]
  const pages = []
  if (bw) for (let i = range[0]; i <= range[1]; i++) {
    pages.push(
      <div key={i} className="g-pg" style={{ top: i * step, width: pw, height: ph }}>
        <PageCanvas i={i} w={Math.round(pw)} onLink={goPage} book={book} />
      </div>,
    )
  }
  return (
    <div className={`page guide g-view g-reader${land ? ' fs' : ''}`}>
      {!land && (
        <div className="g-vh">
          <button className="g-back" onClick={onClose}>‹ Résultats</button>
          {toc != null && <button className="g-toc" onClick={goToc} disabled={cur === toc}>☰ Sommaire</button>}
          <b>{label(cur)}</b>
          <span className="muted g-sm g-vt">{p?.title || p?.chapter}</span>
        </div>
      )}
      <div
        className={`g-canvas g-scroll${pager ? ' pager' : ''}`}
        onWheel={onWheel}
        ref={box}
        onScroll={onScroll}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onDoubleClick={(e) => {
          const r = box.current!.getBoundingClientRect()
          doubleTap(e.clientX - r.left, e.clientY - r.top)
        }}
      >
        <div ref={strip} className="g-strip" style={{ width: pw || '100%', height: n * step, margin: '0 auto' }}>{pages}</div>
      </div>
      {land && (
        <>
          <button className="fs-btn fs-x" aria-label="Fermer le livre" onClick={onClose}>✕</button>
          {toc != null && <button className="fs-btn fs-toc" aria-label="Sommaire" onClick={goToc}>☰</button>}
        </>
      )}
      <span className="fs-pg g-pill">{label(cur)} / {book.pages[n - 1]?.n ?? n}{zoom > 1.05 ? ` · × ${zoom.toFixed(1).replace('.', ',')}` : ''}</span>
    </div>
  )
}
