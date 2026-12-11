import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'

export interface CardDef {
  id: string
  title?: string
  half?: boolean // demi-largeur : deux cartes « half » voisines partagent une ligne
  node: ReactNode
}

const HOLD_MS = 350
const SLOP = 8

/** Cartes réorganisables au doigt : appui long n'importe où sur la carte, ou glisser la poignée. */
export function SortableCards({ cards, order, onOrder, editing, onRemove }: { cards: CardDef[]; order: string[]; onOrder: (o: string[]) => void; editing?: boolean; onRemove?: (id: string) => void }) {
  const ids = [...order.filter((id) => cards.some((c) => c.id === id)), ...cards.map((c) => c.id).filter((id) => !order.includes(id))]
  const [live, setLive] = useState<string[] | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const list = live ?? ids
  const box = useRef<HTMLDivElement>(null)
  const d = useRef<{ id: string; gx: number; gy: number; x: number; y: number; last: string | null; order: string[] } | null>(null)
  const swallow = useRef(false)

  const el = (id: string) => box.current?.querySelector<HTMLElement>(`[data-card="${id}"]`) ?? null

  const place = () => {
    const g = d.current
    const node = g && el(g.id)
    if (!g || !node) return
    node.style.transform = ''
    const r = node.getBoundingClientRect()
    node.style.transform = `translate(${g.x - g.gx - r.left}px, ${g.y - g.gy - r.top}px) scale(1.02)`
  }
  useLayoutEffect(place)

  // Une fois la carte « prise », on bloque le défilement natif pour que le doigt la déplace.
  // Écouteur posé en permanence (non passif) : le navigateur le prend en compte dès le début du geste.
  useEffect(() => {
    const node = box.current
    if (!node) return
    const tm = (ev: TouchEvent) => {
      if (d.current && ev.cancelable) ev.preventDefault()
    }
    node.addEventListener('touchmove', tm, { passive: false })
    return () => node.removeEventListener('touchmove', tm)
  }, [])

  const begin = (id: string, x: number, y: number) => {
    const node = el(id)
    if (!node) return
    const r = node.getBoundingClientRect()
    d.current = { id, gx: x - r.left, gy: y - r.top, x, y, last: null, order: list }
    setLive(list)
    setDragId(id)
    navigator.vibrate?.(15)
  }

  const move = (x: number, y: number) => {
    const g = d.current
    if (!g) return
    g.x = x
    g.y = y
    const scroller = box.current?.closest('.page')
    if (scroller) {
      const sr = scroller.getBoundingClientRect()
      if (y < sr.top + 70) scroller.scrollTop -= 14
      else if (y > Math.min(sr.bottom, window.innerHeight) - 70) scroller.scrollTop += 14
    }
    place()
    const over = g.order.find((id) => {
      if (id === g.id) return false
      const r = el(id)?.getBoundingClientRect()
      return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
    })
    if (!over) g.last = null
    else if (over !== g.last) {
      const next = g.order.filter((id) => id !== g.id)
      const from = g.order.indexOf(g.id)
      const to = g.order.indexOf(over)
      next.splice(to > from ? next.indexOf(over) + 1 : next.indexOf(over), 0, g.id)
      g.order = next
      g.last = over
      setLive(next)
    }
  }

  const end = () => {
    const g = d.current
    if (!g) return
    const node = el(g.id)
    if (node) node.style.transform = ''
    d.current = null
    setDragId(null)
    setLive(null)
    onOrder(g.order)
    swallow.current = true
    setTimeout(() => (swallow.current = false), 350)
  }

  const onPointerDown = (id: string) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (d.current || (e.pointerType === 'mouse' && e.button !== 0)) return
    if ((e.target as HTMLElement).closest('.card-x')) return
    const grip = !!(e.target as HTMLElement).closest('.grip')
    const sx = e.clientX
    const sy = e.clientY
    let timer: ReturnType<typeof setTimeout> | null = null
    const start = () => {
      timer = null
      begin(id, sx, sy)
    }
    if (grip) start()
    else timer = setTimeout(start, HOLD_MS)

    const pm = (ev: PointerEvent) => {
      if (d.current) move(ev.clientX, ev.clientY)
      else if (timer && Math.hypot(ev.clientX - sx, ev.clientY - sy) > SLOP) stop()
    }
    const cm = (ev: Event) => {
      if (d.current || timer) ev.preventDefault()
    }
    const stop = () => {
      if (timer) clearTimeout(timer)
      timer = null
      window.removeEventListener('pointermove', pm)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      window.removeEventListener('contextmenu', cm)
      end()
    }
    window.addEventListener('pointermove', pm)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
    window.addEventListener('contextmenu', cm)
  }

  // Deux demi-cartes voisines partagent une ligne ; une demi-carte isolée prend toute la largeur.
  const span: Record<string, 1 | 2> = {}
  for (let i = 0; i < list.length; i++) {
    const c = cards.find((k) => k.id === list[i])
    const n = cards.find((k) => k.id === list[i + 1])
    if (c?.half && n?.half) {
      span[list[i]] = 1
      span[list[i + 1]] = 1
      i++
    } else span[list[i]] = 2
  }

  return (
    <div
      className={`sortable${dragId ? ' sorting' : ''}${editing ? ' editing' : ''}`}
      ref={box}
      onClickCapture={(e) => {
        if (swallow.current) {
          e.stopPropagation()
          e.preventDefault()
        }
      }}
    >
      {list.map((id) => {
        const c = cards.find((k) => k.id === id)
        if (!c) return null
        return (
          <div key={id} data-card={id} className={`card sort-card${span[id] === 1 ? ' half' : ''}${dragId === id ? ' dragging' : ''}`} onPointerDown={onPointerDown(id)}>
            <span className="grip" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18"><path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /></svg>
            </span>
            {editing && onRemove && (
              <button className="card-x" aria-label="Retirer cette carte de l’accueil" onClick={() => onRemove(id)}>×</button>
            )}
            {c.node}
          </div>
        )
      })}
    </div>
  )
}
