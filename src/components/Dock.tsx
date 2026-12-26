import { useBackClose } from '../backStack'
import { COLORS, multiHas, multiList, multiToggle, SIZES, TEXTURES, URINE_COLORS, URINE_SIZES } from '../diaper/model'
import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Bottle, bottlesOf, breastSecs, dutyNames, EXTRA_ML, sameName, Feed, fmtDur, hhmm, isActive, nextFeedAt, predictNext, stopBreast, tapBreast, warmSec, withBottles, withBreast } from '../model'
import { dictate } from '../speech'
import { MicButton } from '../voice/VoiceSheet'
import { blankFeed, deleteFeed, getState, saveFeed, State } from '../store'
import { HSlider } from './HSlider'
import { Wave } from './Wave'

interface Props {
  s: State
  sorted: Feed[]
  now: Date
  /** Horodate un nouveau biberon avec la quantité préparée et les cases déjà cochées. */
  onStart: (preparedMl: number, extras?: Partial<Extra>) => void
  /** Bandeau déplié ou replié (languette). */
  open: boolean
  onOpen: (open: boolean) => void
  /** Session passée en cours de correction (appui sur une session de l'accueil ou du journal), sinon null. */
  editing: Feed | null
  onEditEnd: () => void
}

const RECENT_MS = 3600000
const QUICK: { key: 'urine' | 'stool' | 'vitD' | 'navel'; label: string }[] = [
  { key: 'urine', label: 'Urine' },
  { key: 'stool', label: 'Selle' },
  { key: 'vitD', label: 'Vit. D' },
  { key: 'navel', label: 'Nombril' },
]
export type Extra = Pick<Feed, 'urine' | 'stool' | 'vitD' | 'navel' | 'notes' | 'tempC' | 'stoolInfo' | 'urineInfo'>
const NO_EXTRA: Extra = { urine: false, stool: false, vitD: false, navel: false, notes: '', tempC: null, stoolInfo: null, urineInfo: null }

const LABELS: Record<string, string> = { jaune: 'jaune', vert: 'vert', brun: 'brun', rouge: 'rouge', noir: 'noir', blanc: 'blanc', claire: 'claire', foncee: 'foncée', rosee: 'rosée' }
const infoLabel = (i?: { color?: string | null; size?: string | null } | null) => (i?.color ? multiList(i.color).map((c) => LABELS[c] ?? c).join(' + ') : i?.size ?? '')

/** Bulle flottante (appui long sur Selle ou Urine) : couleur, texture, quantité. Chaque touche enregistre. */
function DetailBubble({ kind, rect, v, onChange, onClose }: { kind: 'stool' | 'urine'; rect: DOMRect; v: Extra; onChange: (p: Partial<Extra>) => void; onClose: () => void }) {
  useBackClose(true, onClose)
  const stool = kind === 'stool'
  const info = (stool ? v.stoolInfo : v.urineInfo) ?? {}
  const set = (p: Record<string, string | null>) => onChange(stool ? { stoolInfo: { ...v.stoolInfo, ...p } } : { urineInfo: { ...v.urineInfo, ...p } })
  const pick = (k: string, id: string) => set({ [k]: (info as Record<string, string | null | undefined>)[k] === id ? null : id })
  const colors = stool ? COLORS : URINE_COLORS
  const sizes = stool ? SIZES : URINE_SIZES
  // Selle : couleur et texture à choix multiples ; urine : une seule couleur.
  const multi = (k: 'color' | 'texture', id: string) => set({ [k]: multiToggle((info as Record<string, string | null | undefined>)[k], id) })
  const isOn = (k: 'color' | 'texture', id: string) => (stool ? multiHas((info as Record<string, string | null | undefined>)[k], id) : (info as Record<string, string | null | undefined>)[k] === id)
  const alerts = colors.filter((c) => isOn('color', c.id)).map((c) => (c as { alert?: unknown }).alert)
  const arrow = Math.min(window.innerWidth - 30, Math.max(20, rect.left + rect.width / 2 - 9))
  return (
    <div className="db-veil" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="db" role="dialog" aria-label={stool ? 'Détail de la selle' : 'Détail de l’urine'} style={{ bottom: window.innerHeight - rect.top + 12 }}>
        <i className="db-arrow" style={{ left: arrow - 10 }} />
        <div className="db-h">{stool ? 'Selle' : 'Urine'}</div>
        <div className="dp-lbl">Couleur{stool ? <small className="muted"> · plusieurs possibles</small> : null}</div>
        <div className="db-sw">
          {colors.map((c) => (
            <button key={c.id} className={isOn('color', c.id) ? 'on' : ''} aria-pressed={isOn('color', c.id)} onClick={() => (stool ? multi('color', c.id) : pick('color', c.id))}>
              <i style={{ background: c.css }} />
              {c.label.replace(' / gris', '')}
            </button>
          ))}
        </div>
        {stool && (
          <>
            <div className="dp-lbl">Texture <small className="muted">· plusieurs possibles</small></div>
            <div className="db-chips">
              {TEXTURES.map((c) => <button key={c.id} className={isOn('texture', c.id) ? 'on' : ''} aria-pressed={isOn('texture', c.id)} onClick={() => multi('texture', c.id)}>{c.label}</button>)}
            </div>
          </>
        )}
        <div className="dp-lbl">Quantité</div>
        <div className="db-sz">
          {sizes.map((c, i) => (
            <button key={c.id} className={info.size === c.id ? 'on' : ''} aria-pressed={info.size === c.id} onClick={() => pick('size', c.id)}>
              <b style={{ width: 10 + i * 6, height: 10 + i * 6, background: stool ? '#c9a35a' : '#8fc1ff' }} />
              {c.label}
            </button>
          ))}
        </div>
        {stool && alerts.includes('urgent') && <div className="note warn">Selles rouges ou noires : elles peuvent contenir du sang. Appelez Info-Santé 811.</div>}
        {stool && alerts.includes('consult') && <div className="note warn">Selles décolorées : consultez rapidement un médecin (Guide p. 281).</div>}
        {!stool && info.color === 'foncee' && <div className="note warn">Urine foncée : surveille l’hydratation. Si les couches restent peu mouillées, appelez Info-Santé 811.</div>}
        {!stool && info.color === 'rosee' && <div className="note">Taches rosées ou orangées : souvent des cristaux d’urate, sans gravité les premiers jours. Si ça persiste, parlez-en au médecin.</div>}
        <div className="row" style={{ gap: 8 }}>
          <button className="btn danger" onClick={() => { onChange(stool ? { stool: false, stoolInfo: null } : { urine: false, urineInfo: null }); onClose() }}>Retirer</button>
          <button className="cta grow" onClick={onClose}>✓ OK</button>
        </div>
      </div>
    </div>
  )
}

/** Cases, température et observation (saisie ou dictée) : toujours visibles dans le bandeau. */
function Extras({ v, onChange }: { v: Extra; onChange: (p: Partial<Extra>) => void }) {
  const [rec, setRec] = useState(false)
  const [tempOpen, setTempOpen] = useState(false)
  const [bubble, setBubble] = useState<{ kind: 'stool' | 'urine'; rect: DOMRect } | null>(null)
  const press = useRef<ReturnType<typeof setTimeout>>(undefined)
  const fired = useRef(false)
  const [text, setText] = useState(v.notes)
  const input = useRef<HTMLTextAreaElement>(null)
  useEffect(() => setText(v.notes), [v.notes])
  // La zone grandit avec la note : on lit tout sans faire défiler la ligne.
  useLayoutEffect(() => {
    const el = input.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [text])
  const setTemp = (x: number | null) => onChange({ tempC: x == null ? null : Math.round(Math.min(42, Math.max(34, x)) * 10) / 10 })
  const tempTxt = v.tempC != null ? `${v.tempC.toFixed(1).replace('.', ',')} °C` : null
  const speak = async () => {
    setRec(true)
    try {
      const said = await dictate()
      if (said) {
        const next = text ? `${text.trimEnd()} ${said}` : said
        setText(next)
        onChange({ notes: next })
      }
    } catch {
      input.current?.focus() // dictée indisponible : on tape l'observation
    } finally {
      setRec(false)
    }
  }
  return (
    <>
      <div className="quick" role="group" aria-label="Cases de la session">
        {QUICK.map((q) => {
          const long = q.key === 'stool' || q.key === 'urine'
          const badge = q.key === 'stool' && v.stool ? infoLabel(v.stoolInfo) : q.key === 'urine' && v.urine ? infoLabel(v.urineInfo) : ''
          return (
            <button
              key={q.key}
              role="checkbox"
              aria-checked={v[q.key]}
              className={`qchip${v[q.key] ? ' on' : ''}`}
              onClick={() => {
                if (fired.current) { fired.current = false; return }
                onChange({ [q.key]: !v[q.key] })
              }}
              {...(long && {
                onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
                  const el = e.currentTarget
                  fired.current = false
                  clearTimeout(press.current)
                  press.current = setTimeout(() => {
                    fired.current = true
                    navigator.vibrate?.(30)
                    if (!v[q.key]) onChange({ [q.key]: true })
                    setBubble({ kind: q.key as 'stool' | 'urine', rect: el.getBoundingClientRect() })
                  }, 500)
                },
                onPointerUp: () => clearTimeout(press.current),
                onPointerLeave: () => clearTimeout(press.current),
                onPointerCancel: () => clearTimeout(press.current),
                onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
              })}
            >
              {q.label}
              {badge && <i className="qbadge">{badge}</i>}
            </button>
          )
        })}
        <button className={`qchip${v.tempC != null ? ' on' : ''}`} aria-expanded={tempOpen} aria-label="Température" onClick={() => { if (v.tempC == null) setTemp(37); setTempOpen(!tempOpen) }}>
          {tempTxt ?? 'Temp.'}
        </button>
      </div>
      {bubble && <DetailBubble kind={bubble.kind} rect={bubble.rect} v={v} onChange={onChange} onClose={() => setBubble(null)} />}
      {tempOpen && (
        <div className="row between temp-row">
          <button className="btn" onClick={() => { setTemp(null); setTempOpen(false) }}>Effacer</button>
          <span className="row" style={{ gap: 10 }}>
            <button className="step sm" aria-label="Température moins 0,1" onClick={() => setTemp((v.tempC ?? 37) - 0.1)}>−</button>
            <b className="num" style={{ fontSize: 22, minWidth: 86, textAlign: 'center' }}>{tempTxt ?? '—'}</b>
            <button className="step sm" aria-label="Température plus 0,1" onClick={() => setTemp((v.tempC ?? 37) + 0.1)}>+</button>
          </span>
          <button className="btn primary" onClick={() => setTempOpen(false)}>OK</button>
        </div>
      )}
      <div className="obs">
        <textarea
          ref={input}
          rows={1}
          className="input obs-ta"
          placeholder="Observation…"
          aria-label="Observation"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => text !== v.notes && onChange({ notes: text })}
        />
        <button className={`mic${rec ? ' rec' : ''}`} aria-label="Dicter une observation" disabled={rec} onClick={speak}>
          <Wave />
        </button>
      </div>
    </>
  )
}

/** Bandeau repliable : la languette (biberon) se tire vers le haut pour ouvrir, vers le bas pour fermer ; un appui bascule. */
export function Shell({ open, onOpen, live, label, children, icon = '', name = 'biberon' }: { open: boolean; onOpen: (o: boolean) => void; live?: boolean; label: string; children: ReactNode; icon?: string; name?: string }) {
  const y0 = useRef<number | null>(null)
  const up = (y: number) => {
    if (y0.current == null) return
    const dy = y - y0.current
    y0.current = null
    onOpen(dy < -14 ? true : dy > 14 ? false : !open)
  }
  // Un glissement vers le bas depuis le haut du bandeau le referme aussi.
  const grab = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      y0.current = e.clientY
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => up(e.clientY),
    onPointerCancel: () => (y0.current = null),
  }
  // Hauteur du bandeau publiée pour que le bouton du cadran se pose sur son bord (plus de languette).
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const root = document.documentElement.style
    const ro = new ResizeObserver(() => root.setProperty('--dock-h', el.classList.contains('float') ? '0px' : `${el.offsetHeight}px`))
    ro.observe(el)
    return () => {
      ro.disconnect()
      root.setProperty('--dock-h', '0px')
    }
  }, [])
  // Bandeau biberon ouvert : fenêtre flottante au centre (page assombrie, bouton du cadran masqué).
  const float = open && (name === 'biberon' || name === 'de correction' || name === 'poids')
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dock-float', float)
    return () => document.documentElement.classList.remove('dock-float')
  }, [float])
  return (
    <>
    {float && <div className="dock-dim" onClick={() => onOpen(false)} />}
    <div ref={box} className={`dock col dock-${name}${live ? ' on' : ''}${open ? '' : ' closed'}${float ? ' float' : ''}`} aria-label={`Bandeau ${name}`}>
      {open ? (
        <>
          <div className="dock-grip" aria-hidden="true" {...grab}><i /></div>
          <div className="dock-body">{children}</div>
        </>
      ) : (
        <>
          <button className="dock-band" onClick={() => onOpen(true)}>{label}</button>
          {name === 'biberon' && <MicButton className="in-band" />}
        </>
      )}
    </div>
    </>
  )
}

/** Temps de chauffe estimé pour la quantité réglée sur le biberon (Réglages → Chauffe-biberon). */
const Warm = ({ ml }: { ml: number }) => {
  const sec = warmSec(ml, getState().settings.warmTable ?? [])
  if (sec == null) return null
  return (
    <div className="sp-kv warm" aria-live="polite">
      <span>
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
        </svg>
        Chauffe-biberon
      </span>
      <b className="num">{fmtDur(sec)}</b>
    </div>
  )
}

const newBottle = (preparedMl: number): Bottle => ({ preparedMl, drunkMl: null, ts: new Date().toISOString() })

const pad = (n: number) => String(n).padStart(2, '0')
const toLocalInput = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** En-tête de la fiche : n°, heure (touchée = corrigée), auteur, état. */
function Head({ no, feed, pill, onTime, onClose, names, onAuthor }: { no?: number; feed: Feed; pill: string; onTime: (iso: string) => void; onClose?: () => void; names?: string[]; onAuthor?: (n: string) => void }) {
  const [edit, setEdit] = useState(false)
  return (
    <>
    <div className="sp-head">
      {no != null && <span className="sp-no num">{no}</span>}
      {edit ? (
        <input
          className="input sp-time-in"
          type="datetime-local"
          aria-label="Heure de la session"
          autoFocus
          value={toLocalInput(feed.ts)}
          max={toLocalInput(new Date().toISOString())}
          onChange={(e) => e.target.value && onTime(new Date(e.target.value).toISOString())}
          onBlur={() => setEdit(false)}
        />
      ) : (
        <button className="sp-time num" aria-label="Corriger l’heure" onClick={() => setEdit(true)}>{hhmm(feed.ts)}</button>
      )}
      {!(names && onAuthor && names.length > 1) && <span className="sp-who">{feed.author}</span>}
      <span className={`sp-pill${pill === 'en cours' ? ' live' : ''}`}>{pill}</span>
      {onClose && <button className="sp-x" aria-label="Fermer sans enregistrer" onClick={onClose}>✕</button>}
    </div>
    {names && onAuthor && names.length > 1 && (
      <div className="sp-by">
        Donné par
        <span className="who-seg" role="radiogroup" aria-label="Donné par">
          {names.map((n) => (
            <button key={n} type="button" role="radio" aria-checked={sameName(n, feed.author)} className={sameName(n, feed.author) ? 'on' : ''} onClick={() => onAuthor(n)}>{n}</button>
          ))}
        </span>
      </div>
    )}
    </>
  )
}

/** Section Biberons : onglets (biberon, compléments), biberon à curseurs et lecture préparé / non bu / bu. */
function Bottles({
  bottles,
  sel,
  onSel,
  onBottle,
  onAdd,
  onRemove,
  liveRest,
}: {
  bottles: Bottle[]
  sel: number
  onSel: (i: number) => void
  onBottle: (i: number, b: Bottle) => void
  onAdd: () => void
  onRemove?: () => void
  /** Session en cours : reste du biberon ouvert, noté seulement à « Terminer ». */
  liveRest?: { value: number; set: (ml: number) => void }
}) {
  const cur = bottles[sel]
  const open = cur && cur.drunkMl == null
  const rest = cur ? (open ? Math.min(liveRest?.value ?? 0, cur.preparedMl) : cur.preparedMl - (cur.drunkMl ?? 0)) : 0
  const setPrepared = (ml: number) => {
    if (!cur) return
    if (open) onBottle(sel, { ...cur, preparedMl: ml })
    else onBottle(sel, { ...cur, preparedMl: ml, drunkMl: Math.max(0, ml - Math.min(rest, ml)) })
  }
  const setRest = (ml: number) => {
    if (!cur) return
    if (open) liveRest?.set(ml)
    else onBottle(sel, { ...cur, drunkMl: cur.preparedMl - ml })
  }
  return (
    <div className="sp-sec">
      <div className="sp-lbl">Biberons</div>
      <div className="sp-tabs" role="tablist">
        {bottles.map((b, i) => (
          <button key={i} role="tab" aria-selected={i === sel} className={i === sel ? 'on' : ''} onClick={() => onSel(i)}>
            {i === 0 ? 'Biberon' : `Complément ${i}`}
          </button>
        ))}
        <button className="add" onClick={onAdd}>{bottles.length ? '+ Complément' : '+ Biberon'}</button>
      </div>
      {cur ? (
        <>
          <HSlider label="Préparé" value={cur.preparedMl} max={300} onChange={setPrepared} />
          <HSlider label="Non bu (reste)" tone="red" value={rest} max={cur.preparedMl} disabled={cur.preparedMl <= 0} onChange={setRest} />
          <div className="hs-sum">
            <span>Bu <b className="num">{cur.preparedMl > 0 ? `${cur.preparedMl - rest} ml` : '—'}</b></span>
            {rest > 0 && <button className="btn sm" onClick={() => setRest(0)}>Tout bu</button>}
            {onRemove && <button className="btn sm danger" onClick={onRemove}>Retirer</button>}
          </div>
          <Warm ml={cur.preparedMl} />
        </>
      ) : (
        <div className="muted">Tétée sans biberon. Ajoute un biberon si besoin.</div>
      )}
    </div>
  )
}

/** Section Sein : chrono (saisie en direct) ou réglage − / + par minute (correction). */
function Breast({ feed, onTap, onSet, compact }: { feed: Feed | null; onTap?: () => void; onSet?: (secs: number) => void; compact?: boolean }) {
  const running = !!feed?.breastStart
  const [tick, setTick] = useState(() => Date.now())
  // Le bandeau vient de s'ouvrir : un appui dans la seconde qui suit est le doigt qui l'ouvrait, pas un départ de tétée.
  const [shownAt] = useState(() => Date.now())
  const tap = onTap && (() => { if (Date.now() - shownAt > 900) onTap() })
  useEffect(() => {
    if (!running) return
    setTick(Date.now())
    const t = setInterval(() => setTick(Date.now()), 1000)
    return () => clearInterval(t)
  }, [running])
  const secs = feed ? breastSecs(feed, new Date(Math.max(tick, Date.now()))) : { L: 0, R: 0 }
  const total = secs.L + secs.R
  return (
    <div className={`sp-sec sein${compact ? ' compact' : ''}`}>
      {!compact && <div className="sp-lbl">Sein</div>}
      {onSet ? (
        <div className="sp-sein">
          <button className="step sm" aria-label="Une minute de moins" disabled={total <= 0} onClick={() => onSet(Math.max(0, total - 60))}>−</button>
          <div className="chr"><b className="num">{fmtDur(total)}</b><small>par pas de 1'</small></div>
          <button className="step sm" aria-label="Une minute de plus" onClick={() => onSet(total + 60)}>+</button>
        </div>
      ) : (
        <button className={`chr tap${running ? ' run' : ''}`} aria-pressed={running} aria-label="Chrono sein" onClick={tap}>
          <b className="num">{fmtDur(total)}</b>
          <small>{compact ? (running ? 'fin du sein' : 'sein') : running ? 'fin' : total ? 'reprendre' : 'début'}</small>
        </button>
      )}
    </div>
  )
}

/**
 * Fiche unique de la session, dans le bandeau à languette, pensée pour le pouce.
 * Trois états, mêmes blocs dans le même ordre : nouvelle session, session en cours, correction d'une session passée.
 */
export function Dock({ s, sorted, now, onStart, open, onOpen, editing, onEditEnd }: Props) {
  const last = sorted[sorted.length - 1]
  // Confirmation visible à l'arrêt d'une tétée : on voit que c'est enregistré, on ne réappuie pas.
  const [ended, setEnded] = useState<string | null>(null)
  const endT = useRef<ReturnType<typeof setTimeout>>(undefined)
  const say = (msg: string) => {
    clearTimeout(endT.current)
    setEnded(msg)
    endT.current = setTimeout(() => setEnded(null), 4000)
  }
  // Choix « Donné par » : ce téléphone, l'autre parent, et l'auteur actuel s'il n'en fait pas partie (« Babou »…).
  const names = (author: string) => {
    const base = dutyNames(sorted, s.profile?.name ?? '', now)
    return author && !sameName(author, 'Papier') && !base.some((n) => sameName(n, author)) ? [...base, author] : base
  }
  if (editing) {
    const no = sorted.filter((f) => f.ts.slice(0, 10) === editing.ts.slice(0, 10) && f.ts <= editing.ts).length
    return <Edit key={editing.id} initial={editing} no={no} onClose={onEditEnd} names={names(editing.author)} />
  }
  // Une tétée qui tourne reste joignable même si une session plus récente a été créée entre-temps.
  const running = [...sorted].reverse().find((f) => f.breastStart)
  const cur = running ?? (last && isActive(last) ? last : null)
  const toast = ended && <div className="undo-toast" role="status" onClick={() => setEnded(null)}><span>{ended}</span></div>
  if (cur) {
    const idx = bottlesOf(cur).findIndex((b) => b.drunkMl == null)
    const no = sorted.filter((f) => f.ts.slice(0, 10) === cur.ts.slice(0, 10) && f.ts <= cur.ts).length
    return <>{toast}<Ongoing key={`${cur.id}-${idx}`} feed={cur} idx={idx} no={no} open={open} onOpen={onOpen} names={names(cur.author)} onEnded={say} /></>
  }
  return <>{toast}<Idle s={s} sorted={sorted} now={now} last={last} onStart={onStart} open={open} onOpen={onOpen} /></>
}

function Idle({ s, sorted, now, last, onStart, open, onOpen }: Pick<Props, 's' | 'sorted' | 'now' | 'onStart' | 'open' | 'onOpen'> & { last?: Feed }) {
  const pred = predictNext(sorted, s.settings, now)
  const [chosen, setChosen] = useState<number | null>(null)
  const prepared = chosen ?? pred.prepareMl
  // Cases cochées avant de lancer : reportées sur la session au démarrage (biberon ou sein).
  const [draft, setDraft] = useState<Extra>(NO_EXTRA)
  const picked = (): Partial<Extra> => ({
    ...(draft.urine && { urine: true }),
    ...(draft.stool && { stool: true }),
    ...(draft.vitD && { vitD: true }),
    ...(draft.navel && { navel: true }),
    ...(draft.notes && { notes: draft.notes }),
    ...(draft.tempC != null && { tempC: draft.tempC }),
    ...(draft.stool && draft.stoolInfo && { stoolInfo: draft.stoolInfo }),
    ...(draft.urine && draft.urineInfo && { urineInfo: draft.urineInfo }),
  })
  // Pendant l'heure qui suit le dernier biberon, sein et complément se rattachent à la même session.
  const recent = last && now.getTime() - new Date(last.ts).getTime() < RECENT_MS ? last : null
  const startBreast = () => {
    const at = new Date()
    // Nouvelle session : la tétée part de zéro (la session précédente garde son propre temps).
    saveFeed(tapBreast({ ...withBottles(blankFeed(at), []), ...picked() }, 'L', at))
    setDraft(NO_EXTRA)
  }
  const nextAt = nextFeedAt(sorted, s.settings.intervalMin)
  const next = nextAt ? hhmm(nextAt) : null
  const launch = () => {
    if (prepared === 0) return
    navigator.vibrate?.(30)
    onStart(prepared, picked())
    setChosen(null)
    setDraft(NO_EXTRA)
  }
  return (
    <Shell open={open} onOpen={onOpen} label={`Biberon${pred.prepareMl ? ` · ${pred.prepareMl} ml suggérés` : ''}`}>
      <div className="sp-head">
        <span className="sp-title">Nouvelle session</span>
        {next && <span className="sp-pill">prochain {next}</span>}
      </div>
      <div className="sp-sec">
        <HSlider label="Préparé" value={prepared} max={300} onChange={setChosen} hint={pred.prepareMl > 0 ? `Suggestion : ${pred.prepareMl} ml` : undefined} />
        <Warm ml={prepared} />
      </div>
      <div className="sp-sec"><Extras v={draft} onChange={(p) => setDraft({ ...draft, ...p })} /></div>
      {recent && (
        <button className="btn" onClick={() => { saveFeed({ ...withBottles(recent, [...bottlesOf(recent), newBottle(EXTRA_ML)]), ...picked() }); setDraft(NO_EXTRA) }}>
          + Complément au biberon de {hhmm(recent.ts)}
        </button>
      )}
      <div className="row launch-row">
        <Breast feed={null} onTap={startBreast} compact />
        <button className="cta grow" disabled={prepared === 0} onClick={launch}>Lancer le biberon</button>
      </div>
    </Shell>
  )
}

function Ongoing({ feed, idx, no, open, onOpen, names, onEnded }: { feed: Feed; idx: number; no: number; open: boolean; onOpen: (o: boolean) => void; names: string[]; onEnded: (msg: string) => void }) {
  const bottles = bottlesOf(feed)
  // Toujours repartir de la version enregistrée : une observation validée juste avant (perte du focus) n'est pas écrasée.
  const latest = (): Feed => getState().feeds[feed.id] ?? feed
  const [sel, setSel] = useState(Math.max(0, idx >= 0 ? idx : bottles.length - 1))
  const [rest, setRest] = useState(0) // par défaut : tout bu ; on remonte le rond foncé s'il reste du lait
  const openIdx = idx
  /** Session avec le biberon ouvert noté (bu = préparé − reste) et, au besoin, un biberon ajouté. */
  const withCurrent = (extra?: Bottle): Feed => {
    const base = latest()
    const bs = bottlesOf(base)
    const next = openIdx >= 0 ? bs.map((b, i) => (i === openIdx ? { ...b, drunkMl: b.preparedMl - Math.min(rest, b.preparedMl) } : b)) : bs
    return withBottles(base, extra ? [...next, extra] : next)
  }
  const finish = () => {
    const at = new Date()
    const done = { ...stopBreast(withCurrent(), at), endedAt: at.toISOString() }
    saveFeed(done)
    if (feed.breastStart) { const b = breastSecs(done, at); onEnded(`Tétée enregistrée · ${fmtDur(b.L + b.R)}`) }
    onOpen(false)
  }
  return (
    <Shell open={open} onOpen={onOpen} live label={`Session de ${hhmm(feed.ts)} en cours`}>
      <Head no={no} feed={feed} pill="en cours" onTime={(ts) => saveFeed({ ...latest(), ts })} names={names} onAuthor={(author) => saveFeed({ ...latest(), author })} />
      <Bottles
        bottles={bottles}
        sel={sel}
        onSel={setSel}
        onBottle={(i, b) => saveFeed(withBottles(latest(), bottlesOf(latest()).map((x, j) => (j === i ? b : x))))}
        onAdd={() => {
          // Le biberon ouvert est noté (avec son reste) avant d'ouvrir le complément.
          saveFeed(withCurrent(newBottle(bottles.length ? EXTRA_ML : 90)))
          setSel(bottles.length)
        }}
        liveRest={{ value: rest, set: setRest }}
      />
      <div className="sp-sec"><Extras v={feed} onChange={(p) => saveFeed({ ...latest(), ...p })} /></div>
      <div className="row launch-row">
      <Breast
        feed={feed}
        compact
        onTap={() => {
          const at = new Date()
          const next = tapBreast(latest(), feed.breastSide ?? 'L', at)
          const b = breastSecs(next, at)
          // Lancé par erreur : arrêté en moins de 15 s, sans biberon, case ni note → on n'en garde pas trace.
          const empty = !next.breastStart && b.L + b.R < 15 && !bottlesOf(next).length && !next.urine && !next.stool && !next.vitD && !next.navel && !next.notes && next.tempC == null
          if (empty) deleteFeed(next.id)
          else saveFeed(next)
          // Tétée arrêtée sur une session sans biberon en cours : la fenêtre se ferme avec la durée enregistrée.
          if (!next.breastStart && !empty && bottlesOf(next).every((x) => x.drunkMl != null)) {
            onEnded(`Tétée enregistrée · ${fmtDur(b.L + b.R)}`)
            onOpen(false)
          }
        }}
      />
        <button className="cta grow" onClick={finish}>✓ Terminer</button>
      </div>
    </Shell>
  )
}

/** Correction d'une session passée : brouillon local, enregistré d'un coup. */
function Edit({ initial, no, onClose, names }: { initial: Feed; no: number; onClose: () => void; names: string[] }) {
  const [f, setF] = useState<Feed>(initial)
  const [bottles, setBottles] = useState<Bottle[]>(() => bottlesOf(initial))
  const [sel, setSel] = useState(0)
  const secs = breastSecs({ ...f, breastStart: null }, new Date())
  const save = () => {
    saveFeed(withBottles(f, bottles.filter((b) => b.preparedMl > 0)))
    onClose()
  }
  return (
    <>
      <Shell open onOpen={(o) => !o && onClose()} name="de correction" label="">
        <Head no={no} feed={f} pill="modification" onTime={(ts) => setF({ ...f, ts })} onClose={onClose} names={names} onAuthor={(author) => setF({ ...f, author })} />
        <Bottles
          bottles={bottles}
          sel={Math.min(sel, Math.max(0, bottles.length - 1))}
          onSel={setSel}
          onBottle={(i, b) => setBottles(bottles.map((x, j) => (j === i ? b : x)))}
          onAdd={() => {
            setBottles([...bottles, { preparedMl: bottles.length ? EXTRA_ML : 90, drunkMl: bottles.length ? EXTRA_ML : 90, ts: f.ts }])
            setSel(bottles.length)
          }}
          onRemove={() => {
            setBottles(bottles.filter((_, i) => i !== sel))
            setSel(Math.max(0, sel - 1))
          }}
        />
        <div className="sp-sec"><Extras v={f} onChange={(p) => setF({ ...f, ...p })} /></div>
        <Breast feed={f} onSet={(total) => setF(withBreast(f, Math.max(0, total - secs.R), Math.min(secs.R, total)))} />
        <div className="row edit-actions" style={{ gap: 8 }}>
          <button
            className="btn danger"
            onClick={() => {
              if (confirm('Supprimer cette session ?')) {
                deleteFeed(f.id)
                onClose()
              }
            }}
          >
            Supprimer
          </button>
          <button className="cta grow" onClick={save}>Enregistrer</button>
        </div>
      </Shell>
    </>
  )
}
