import { useEffect, useRef, useState } from 'react'
import { setNavSlots } from '../store'

export type Tab = 'home' | 'journal' | 'stats' | 'growth' | 'guide' | 'settings'

export const SECTIONS: { id: Tab; label: string; icon: string }[] = [
  { id: 'home', label: 'Accueil', icon: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z' },
  { id: 'journal', label: 'Journal', icon: 'M4 5h16M4 12h16M4 19h16' },
  { id: 'stats', label: 'Stats', icon: 'M4 20V10M10 20V4M16 20v-7M22 20H2' },
  { id: 'growth', label: 'Poids', icon: 'M3 17l5-6 4 3 5-8 4 5M3 21h18' },
  { id: 'guide', label: 'Guide', icon: 'M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5zM4 21.5A2.5 2.5 0 0 1 6.5 19H20v3H6.5M8 7h8M8 11h6' },
  { id: 'settings', label: 'Réglages', icon: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2' },
]
const byId = (id: string) => SECTIONS.find((x) => x.id === id)
const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
)

const HOLD_MS = 3000

/** Slots valides : 4 sections distinctes ; complétés avec les sections par défaut si besoin. */
export const cleanSlots = (slots: string[]): Tab[] => {
  const out: Tab[] = []
  for (const id of [...slots, 'journal', 'stats', 'growth', 'guide', 'home', 'settings']) if (byId(id) && !out.includes(id as Tab)) out.push(id as Tab)
  return out.slice(0, 4)
}

/** Ferme le cadran ou le mode réorganisation (geste retour). */
export const navBack: { current: () => boolean } = { current: () => false }

export function Nav({ tab, slots: rawSlots, onTab, onBottle }: { tab: Tab; slots: string[]; onTab: (t: Tab) => void; onBottle: () => void }) {
  const slots = cleanSlots(rawSlots)
  const [dial, setDial] = useState(false)
  // Rotation du cadran (radians), mémorisée sur ce téléphone : on amène l'icône voulue sous le pouce.
  const STEP = (2 * Math.PI) / SECTIONS.length
  const [rot, setRot] = useState(() => Number(localStorage.getItem('alibaby.dialRot')) || 0)
  const [turning, setTurning] = useState(false)
  const dialRef = useRef<HTMLDivElement>(null)
  const spin = useRef<{ a: number; r: number; moved: boolean } | null>(null)
  const angleAt = (x: number, y: number) => {
    const b = dialRef.current!.getBoundingClientRect()
    return Math.atan2(y - (b.top + b.height / 2), x - (b.left + b.width / 2))
  }
  const settle = (v: number) => {
    const snapped = Math.round(v / STEP) * STEP
    setRot(snapped)
    localStorage.setItem('alibaby.dialRot', String(snapped))
  }
  const [edit, setEdit] = useState(false)
  const [holding, setHolding] = useState<number | null>(null)
  const [picked, setPicked] = useState<{ from: 'slot' | 'tray'; id: Tab; slot?: number } | null>(null)
  const [drag, setDrag] = useState<{ id: Tab; x: number; y: number } | null>(null)
  const hold = useRef<{ t: number; x: number; y: number; slot: number } | null>(null)
  const dragFrom = useRef<{ from: 'slot' | 'tray'; id: Tab; slot?: number; x: number; y: number; moved: boolean } | null>(null)

  navBack.current = () => {
    if (dial) setDial(false)
    else if (edit) setEdit(false)
    else return false
    return true
  }
  useEffect(() => () => void (navBack.current = () => false), [])
  useEffect(() => {
    if (!edit) setPicked(null)
  }, [edit])

  // Appui long de 3 s sur un raccourci : passe en mode réorganisation (un anneau se remplit pendant l'appui).
  const startHold = (e: React.PointerEvent, slot: number) => {
    if (edit) return
    const t = window.setTimeout(() => {
      hold.current = null
      setHolding(null)
      setEdit(true)
      navigator.vibrate?.(40)
    }, HOLD_MS)
    hold.current = { t, x: e.clientX, y: e.clientY, slot }
    setHolding(slot)
  }
  const cancelHold = () => {
    if (hold.current) clearTimeout(hold.current.t)
    hold.current = null
    setHolding(null)
  }
  const moveHold = (e: React.PointerEvent) => {
    const h = hold.current
    if (h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 12) cancelHold()
  }

  // Réorganisation : glisser un bouton sur un autre (ou toucher l'un puis l'autre).
  const place = (src: { from: 'slot' | 'tray'; id: Tab; slot?: number }, target: number) => {
    const next = [...slots]
    if (src.from === 'slot' && src.slot != null) [next[src.slot], next[target]] = [next[target], next[src.slot]]
    else next[target] = src.id
    setNavSlots(next)
  }
  const slotAt = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y)?.closest('[data-slot]') as HTMLElement | null
    return el ? Number(el.dataset.slot) : null
  }
  const dragStart = (e: React.PointerEvent, src: { from: 'slot' | 'tray'; id: Tab; slot?: number }) => {
    if (!edit) return
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    dragFrom.current = { ...src, x: e.clientX, y: e.clientY, moved: false }
  }
  const dragMove = (e: React.PointerEvent) => {
    const d = dragFrom.current
    if (!d) return
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return
    d.moved = true
    setDrag({ id: d.id, x: e.clientX, y: e.clientY })
  }
  const dragEnd = (e: React.PointerEvent) => {
    const d = dragFrom.current
    dragFrom.current = null
    setDrag(null)
    if (!d) return
    if (d.moved) {
      const t = slotAt(e.clientX, e.clientY)
      if (t != null) place(d, t)
      setPicked(null)
      return
    }
    // Simple toucher : sélectionne, puis un second toucher sur un emplacement place le bouton.
    if (picked && d.from === 'slot' && d.slot != null && !(picked.from === 'slot' && picked.slot === d.slot)) {
      place(picked, d.slot)
      setPicked(null)
    } else if (picked && picked.from === 'slot' && d.from === 'tray' && picked.slot != null) {
      place(d, picked.slot)
      setPicked(null)
    } else setPicked(picked && picked.id === d.id ? null : d)
  }

  const slotBtn = (i: number) => {
    const sec = byId(slots[i])!
    return (
      <button
        key={sec.id}
        data-slot={i}
        className={`${tab === sec.id && !edit ? 'on' : ''}${holding === i ? ' holding' : ''}${edit ? ' wiggle' : ''}${picked?.from === 'slot' && picked.slot === i ? ' picked' : ''}`}
        aria-current={tab === sec.id ? 'page' : undefined}
        onPointerDown={(e) => (edit ? dragStart(e, { from: 'slot', id: sec.id, slot: i }) : startHold(e, i))}
        onPointerMove={(e) => (edit ? dragMove(e) : moveHold(e))}
        onPointerUp={(e) => (edit ? dragEnd(e) : cancelHold())}
        onPointerCancel={() => (edit ? ((dragFrom.current = null), setDrag(null)) : cancelHold())}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => !edit && onTab(sec.id)}
      >
        <Icon d={sec.icon} />
        {sec.label}
        {holding === i && <svg className="hold-ring" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19" /></svg>}
      </button>
    )
  }

  const tray = SECTIONS.filter((x) => !slots.includes(x.id))
  return (
    <>
      {edit && (
        <div className="nav-edit">
          <div className="nav-edit-h">
            <span>Glisse un bouton sur un autre pour l'échanger</span>
            <button className="btn primary" onClick={() => setEdit(false)}>Terminé</button>
          </div>
          <div className="nav-tray">
            {tray.map((x) => (
              <button
                key={x.id}
                className={picked?.from === 'tray' && picked.id === x.id ? 'picked' : ''}
                onPointerDown={(e) => dragStart(e, { from: 'tray', id: x.id })}
                onPointerMove={dragMove}
                onPointerUp={dragEnd}
                onPointerCancel={() => ((dragFrom.current = null), setDrag(null))}
              >
                <Icon d={x.icon} />
                {x.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {dial && (
        <div className="dial-veil" onClick={() => setDial(false)}>
          <div
            ref={dialRef}
            className={`dial${turning ? ' turning' : ''}`}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Toutes les sections (tourner pour déplacer les icônes)"
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).closest('.dial-center')) return
              spin.current = { a: angleAt(e.clientX, e.clientY), r: rot, moved: false }
            }}
            onPointerMove={(e) => {
              const sp = spin.current
              if (!sp) return
              let d = angleAt(e.clientX, e.clientY) - sp.a
              if (d > Math.PI) d -= 2 * Math.PI
              if (d < -Math.PI) d += 2 * Math.PI
              if (!sp.moved && Math.abs(d) < 0.12) return
              if (!sp.moved) {
                sp.moved = true
                setTurning(true)
                ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
              }
              setRot(sp.r + d)
            }}
            onPointerUp={() => {
              const sp = spin.current
              if (sp?.moved) {
                setTurning(false)
                setRot((v) => {
                  settle(v)
                  return v
                })
                // le clic qui suit un tour ne doit pas ouvrir une section
                setTimeout(() => (spin.current = null), 0)
              } else spin.current = null
            }}
            onPointerCancel={() => {
              spin.current = null
              setTurning(false)
              settle(rot)
            }}
            onWheel={(e) => settle(rot + Math.sign(e.deltaY) * STEP)}
          >
            {SECTIONS.map((x, i) => {
              const a = -Math.PI / 2 + i * STEP + rot
              return (
                <button
                  key={x.id}
                  className={`dial-btn${tab === x.id ? ' on' : ''}`}
                  style={{ left: `${50 + 38 * Math.cos(a)}%`, top: `${50 + 38 * Math.sin(a)}%` }}
                  onClick={() => {
                    if (spin.current?.moved) return
                    setDial(false)
                    onTab(x.id)
                  }}
                >
                  <Icon d={x.icon} />
                  <small>{x.label}</small>
                </button>
              )
            })}
            <button
              className="dial-center"
              onClick={() => {
                setDial(false)
                onBottle()
              }}
            >
              <span aria-hidden="true">🍼</span>
              Biberon
            </button>
            <div className="dial-hint">Fais tourner le cadran du doigt</div>
          </div>
        </div>
      )}
      <nav className={`nav nav5${edit ? ' editing' : ''}`}>
        {slotBtn(0)}
        {slotBtn(1)}
        <button className={`dial-tab${dial ? ' on' : ''}`} aria-label="Ouvrir le cadran des sections" aria-expanded={dial} onClick={() => !edit && setDial((v) => !v)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <circle cx="12" cy="12" r="3.2" fill="currentColor" />
          </svg>
        </button>
        {slotBtn(2)}
        {slotBtn(3)}
      </nav>
      {drag && (
        <div className="nav-ghost" style={{ left: drag.x, top: drag.y }}>
          <Icon d={byId(drag.id)!.icon} />
          {byId(drag.id)!.label}
        </div>
      )}
    </>
  )
}
