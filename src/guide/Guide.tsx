import { useEffect, useMemo, useRef, useState } from 'react'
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
          <div className="g-book" aria-hidden="true">📘</div>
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
        <span aria-hidden="true">🔍</span>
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
                    💬 Demander dans Claude <small>abonnement</small>
                  </button>
                  {aiKey() && (
                    <button className="btn g-ask" onClick={() => void ask()}>
                      ✨ Réponse ici <small>{AI_MODELS.find((m) => m.id === aiModel())?.label} · API</small>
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
                  <div className="g-lbl">✨ Réponse de l’IA, d’après le livre{ai.busy && ' …'}</div>
                  {ai.err ? <div className="note err">{ai.err}</div> : <div className="g-ans-t">{ai.text ? withPages(ai.text) : <span className="muted">Lecture des passages…</span>}</div>}
                  {!ai.busy && !ai.err && <div className="muted g-sm">Rédigé par une IA à partir des pages citées : vérifie dans le livre. En cas de doute, Info-Santé 811.</div>}
                  {ai.busy && <button className="btn ghost" onClick={() => aiStop.current?.abort()}>Arrêter</button>}
                </div>
              )}
            </div>
          )}
          {res.index.length > 0 && (
            <div className="g-idx">
              <div className="g-lbl">📑 Dans l'index du livre</div>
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

/** Une colonne du livre ≈ 47 % de la largeur de la page : ce zoom la met à la largeur de l'écran. */
const COL_ZOOM = 2.05
const LAND_COL_ZOOM = 1.8 // paysage : la colonne de droite et le bandeau latéral tiennent en entier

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

function Viewer({ book, at, onAt, onClose }: { book: Book; at: number; onAt: (at: number) => void; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const box = useRef<HTMLDivElement>(null)
  // Portrait : une colonne du livre (la page en a deux) à la largeur de l'écran ; paysage : la page entière.
  const portrait = () => window.innerHeight > window.innerWidth
  const [land, setLand] = useState(() => !portrait())
  const [colMode0, setColMode] = useState(() => localStorage.getItem('alibaby.guideCol') !== '0')
  const colMode = land || colMode0 // paysage : toujours une colonne à la largeur de l'écran, en plein écran
  const [extra, setExtra] = useState(1)
  const zoom = (colMode ? (land ? LAND_COL_ZOOM : COL_ZOOM) : 1) * extra
  const [links, setLinks] = useState<PageLink[]>([])
  const [toc, setToc] = useState<number | null>(null)
  useEffect(() => {
    void getDoc().then(findToc).then(setToc).catch(() => {})
  }, [])
  useEffect(() => {
    const on = () => setLand(!portrait())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  useEffect(() => {
    document.documentElement.classList.toggle('guide-fs', land)
    return () => document.documentElement.classList.remove('guide-fs')
  }, [land])
  // Glisser gauche / droite : page suivante / précédente (en lecture par colonne, seulement depuis le bord).
  const swipe = useRef<{ x: number; y: number; t: number; atL: boolean; atR: boolean } | null>(null)
  const onTouchStart = (e: React.TouchEvent) => {
    const el = box.current
    if (!el || e.touches.length !== 1) return (swipe.current = null)
    const max = el.scrollWidth - el.clientWidth
    swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now(), atL: el.scrollLeft <= 2, atR: el.scrollLeft >= max - 2 }
  }
  const onTouchEnd = (e: React.TouchEvent) => {
    const st = swipe.current
    swipe.current = null
    if (!st || e.changedTouches.length !== 1) return
    const dx = e.changedTouches[0].clientX - st.x
    const dy = e.changedTouches[0].clientY - st.y
    if (Date.now() - st.t > 800 || Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return
    if (land) return dx < 0 ? stepNext() : stepPrev() // paysage : colonne par colonne
    if (dx < 0 && st.atR && at < book.pages.length - 1) onAt(at + 1)
    else if (dx > 0 && st.atL && at > 0) onAt(at - 1)
  }
  const [side, setSide] = useState<0 | 1>(0)
  const [err, setErr] = useState('')
  const toggleCol = () => {
    localStorage.setItem('alibaby.guideCol', colMode ? '0' : '1')
    setColMode(!colMode)
    setExtra(1)
  }
  // Va à la colonne gauche / droite (glisser marche aussi, avec arrêt sur chaque colonne).
  const goSide = (k: 0 | 1) => {
    const el = box.current
    if (!el) return
    el.scrollTo({ left: k ? el.scrollWidth - el.clientWidth : 0, top: 0, behavior: 'smooth' })
  }
  const goToc = () => (toc == null ? undefined : at === toc ? goSide(0) : onAt(toc))
  // Paysage : colonne de gauche → colonne de droite → page suivante (et l'inverse en arrière).
  const startRight = useRef(false)
  const stepNext = () => {
    if (side === 0) return goSide(1)
    if (at < book.pages.length - 1) onAt(at + 1)
  }
  const stepPrev = () => {
    if (side === 1) return goSide(0)
    if (at > 0) {
      startRight.current = true
      onAt(at - 1)
    }
  }
  useEffect(() => {
    const el = box.current
    if (!el) return
    const on = () => setSide(el.scrollLeft > (el.scrollWidth - el.clientWidth) / 2 ? 1 : 0)
    el.addEventListener('scroll', on, { passive: true })
    return () => el.removeEventListener('scroll', on)
  }, [])
  const p = book.pages[at]
  useEffect(() => {
    let task: { cancel: () => void } | null = null
    let dead = false
    void (async () => {
      try {
        const doc = await getDoc()
        if (dead || !canvas.current || !box.current) return
        const w = Math.max(200, box.current.clientWidth) * zoom
        task = await renderPage(doc, at + 1, canvas.current, w)
        const ls = await pageLinks(doc, at + 1, w)
        if (!dead) setLinks(ls)
        // Nouvelle page : on repart en haut de la colonne de gauche.
        // (en revenant en arrière en paysage : directement sur la colonne de droite).
        const el = box.current
        if (el) el.scrollTo({ left: startRight.current ? el.scrollWidth - el.clientWidth : 0, top: 0 })
        startRight.current = false
      } catch (e) {
        if (!dead) setErr(e instanceof Error ? e.message : String(e))
      }
    })()
    return () => {
      dead = true
      task?.cancel()
    }
  }, [at, zoom, land])
  const prev = at > 0 ? book.pages[at - 1] : null
  const next = at < book.pages.length - 1 ? book.pages[at + 1] : null
  const label = (pg: typeof p | null, i: number) => (pg?.n != null ? `p. ${pg.n}` : `page ${i + 1}`)
  const short = (pg: typeof p | null, i: number) => (pg?.n != null ? `${pg.n}` : `${i + 1}`)
  return (
    <div className={`page guide g-view${land ? ' fs' : ''}`}>
      {!land && <div className="g-vh">
        <button className="g-back" onClick={onClose}>‹ Résultats</button>
        {toc != null && <button className="g-toc" onClick={goToc} disabled={at === toc}>☰ Sommaire</button>}
        <b>{label(p, at)}</b>
        <span className="muted g-sm g-vt">{p.title || p.chapter}</span>
      </div>}
      <div className={`g-canvas${colMode ? ' cols' : ''}`} ref={box} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div className="g-sheet">
          <canvas ref={canvas} />
          {links.map((l, i) => (
            <button key={i} className="g-link" style={{ left: l.left, top: l.top, width: l.width, height: l.height }} aria-label={`Aller à la page ${book.pages[l.to]?.n ?? l.to + 1}`} onClick={() => onAt(l.to)} />
          ))}
          {colMode && <><i className="g-snap l" /><i className="g-snap r" /></>}
        </div>
        {err && <div className="g-err">{err}</div>}
      </div>
      {land && (
        <>
          <button className="fs-btn fs-nav fs-l" disabled={!prev && side === 0} aria-label="Colonne précédente" onClick={stepPrev}>‹</button>
          <button className="fs-btn fs-nav fs-r" disabled={!next && side === 1} aria-label="Colonne suivante" onClick={stepNext}>›</button>
          <button className="fs-btn fs-x" aria-label="Fermer le livre" onClick={onClose}>✕</button>
          {toc != null && <button className="fs-btn fs-toc" aria-label="Sommaire" onClick={goToc}>☰</button>}
          <span className="fs-pg">{label(p, at)} · colonne {side + 1}/2</span>
        </>
      )}
      {!land && <div className="g-pnav">
        <button disabled={!prev} aria-label="Page précédente" onClick={() => onAt(at - 1)}>‹ {prev ? short(prev, at - 1) : ''}</button>
        <div className="g-zoom">
          {colMode && (
            <span className="g-cols" role="group" aria-label="Colonne">
              <button className={side === 0 ? 'on' : ''} onClick={() => goSide(0)} aria-label="Colonne de gauche">◧</button>
              <button className={side === 1 ? 'on' : ''} onClick={() => goSide(1)} aria-label="Colonne de droite">◨</button>
            </span>
          )}
          <button className="g-mode" onClick={toggleCol} aria-label={colMode ? 'Voir la page entière' : 'Lire colonne par colonne'}>{colMode ? 'Page' : 'Colonne'}</button>
          <button aria-label="Dézoomer" disabled={extra <= 1} onClick={() => setExtra((z) => Math.max(1, +(z - 0.25).toFixed(2)))}>−</button>
          <button aria-label="Zoomer" disabled={zoom >= 3.2} onClick={() => setExtra((z) => +(z + 0.25).toFixed(2))}>+</button>
        </div>
        <button disabled={!next} aria-label="Page suivante" onClick={() => onAt(at + 1)}>{next ? short(next, at + 1) : ''} ›</button>
      </div>}
    </div>
  )
}
