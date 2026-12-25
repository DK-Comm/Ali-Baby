import { useEffect, useRef, useState } from 'react'

export type Tab = 'home' | 'journal' | 'stats' | 'allait' | 'couche' | 'growth' | 'guide' | 'carnet' | 'parle' | 'settings'

export const SECTIONS: { id: Tab; label: string; icon: string }[] = [
  { id: 'home', label: 'Accueil', icon: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z' },
  { id: 'journal', label: 'Journal', icon: 'M4 5h16M4 12h16M4 19h16' },
  { id: 'stats', label: 'Stats', icon: 'M4 20V10M10 20V4M16 20v-7M22 20H2' },
  { id: 'allait', label: 'Allaitement', icon: 'M12 21c-4.4 0-8-3.1-8-7.5C4 8 8 3 12 3s8 5 8 10.5c0 4.4-3.6 7.5-8 7.5zM12 13.5a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2z' },
  { id: 'couche', label: 'Couche', icon: 'M3 7h18l-2 7a7 7 0 0 1-14 0zM3 7l3 4M21 7l-3 4' },
  { id: 'growth', label: 'Poids', icon: 'M3 17l5-6 4 3 5-8 4 5M3 21h18' },
  { id: 'guide', label: 'Guide', icon: 'M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5zM4 21.5A2.5 2.5 0 0 1 6.5 19H20v3H6.5M8 7h8M8 11h6' },
  { id: 'carnet', label: 'Carnet', icon: 'M5 3h12a2 2 0 0 1 2 2v16H7a2 2 0 0 1-2-2zM5 17a2 2 0 0 1 2-2h12M10 7v6M7 10h6' },
  { id: 'parle', label: 'Parle', icon: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5' },
  { id: 'settings', label: 'Réglages', icon: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2' },
]
const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
)

/** Ferme le cadran (geste retour). */
export const navBack: { current: () => boolean } = { current: () => false }

/**
 * Navigation : plus de barre du bas. Un bouton rond flottant ouvre le cadran de toutes les sections ;
 * il reste toujours en bas de l'écran, au centre.
 */
export function Nav({ tab, onTab, onBottle }: { tab: Tab; onTab: (t: Tab) => void; onBottle: () => void }) {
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
  useEffect(() => {
    navBack.current = () => {
      if (!dial) return false
      setDial(false)
      return true
    }
  }, [dial])
  return (
    <>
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
              <svg className="ic-bottle" viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 2h6M10 2v3l-2 3v12a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V8l-2-3V2"/><path d="M8 12h8M8 16h3"/></svg>
              Biberon
            </button>
            <div className="dial-hint">Fais tourner le cadran du doigt</div>
          </div>
        </div>
      )}
      <button className={`dial-fab${dial ? ' on' : ''}`} aria-label="Ouvrir le cadran des sections" aria-expanded={dial} onClick={() => setDial((v) => !v)}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="3.2" fill="currentColor" />
        </svg>
      </button>
    </>
  )
}
