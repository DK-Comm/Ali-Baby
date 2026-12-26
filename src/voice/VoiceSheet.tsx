import { useBackClose } from '../backStack'
import { useEffect, useRef, useState } from 'react'
import { dictate } from '../speech'
import { actionLabel, parseVoice, VoiceAction } from './parse'
import { applyVoice } from './apply'
import { getState } from '../store'
import { onVoiceTile, takeVoice, voiceDone } from '../alarm'
import { Wave } from '../components/Wave'

type Step =
  | { k: 'listen' }
  | { k: 'confirm'; text: string; actions: VoiceAction[] }
  | { k: 'done'; text: string; actions: VoiceAction[]; undo: () => void }
  | { k: 'none'; text: string }
  | { k: 'error'; msg: string }

const listeners = new Set<() => void>()
/** Ouvre l'écoute (bouton micro, tuile Android…). */
export const openVoice = () => listeners.forEach((l) => l())

const EXAMPLES = ['biberon 90', 'il a bu 70', 'reste 20', 'début sein gauche', 'fin sein', 'urine et selle', 'couche selle', 'vitamine D', 'température 37,2', 'note : …']

export function VoiceSheet({ onClose }: { onClose?: () => void }) {
  const [step, setStep] = useState<Step | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const tile = useRef(false)
  const closer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const listen = async () => {
    clearTimeout(timer.current)
    clearTimeout(closer.current)
    setStep({ k: 'listen' })
    try {
      const text = await dictate('Ali-Baby : dis une action', false)
      const actions = parseVoice(text)
      if (!actions.length) return setStep({ k: 'none', text })
      setStep({ k: 'confirm', text, actions })
    } catch (e) {
      setStep({ k: 'error', msg: e instanceof Error ? e.message : String(e) })
    }
  }
  useEffect(() => {
    const l = () => void listen()
    listeners.add(l)
    // Tuile Android du panneau rapide (appli fermée ou en arrière-plan)
    const fromTile = () =>
      void takeVoice().then((r) => {
        if (!r.voice) return
        tile.current = true
        void listen()
      })
    fromTile()
    const off = onVoiceTile(fromTile)
    return () => {
      listeners.delete(l)
      off()
    }
  }, [])

  const commit = (s: Extract<Step, { k: 'confirm' }>) => {
    clearTimeout(timer.current)
    const undo = applyVoice(s.actions)
    navigator.vibrate?.(30)
    setStep({ k: 'done', text: s.text, actions: s.actions, undo })
    clearTimeout(closer.current)
    closer.current = setTimeout(close, 2500)
  }
  // Enregistrement automatique 3 s après la confirmation, sauf « Annuler ».
  useEffect(() => {
    if (step?.k !== 'confirm') return
    timer.current = setTimeout(() => commit(step), 3000)
    return () => clearTimeout(timer.current)
  }, [step])

  const close = () => {
    if (tile.current) {
      tile.current = false
      voiceDone()
    }
    clearTimeout(timer.current)
    clearTimeout(closer.current)
    setStep(null)
    onClose?.()
  }
  useBackClose(!!step, close)
  if (!step) return null
  const who = getState().profile?.name ?? ''
  return (
    <div className="vs-veil" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="vs-sheet vs-float" role="dialog" aria-label="Commande vocale">
        {step.k === 'listen' && (
          <div className="vs-listen">
            <div className="vs-mic"><Wave size={40} /></div>
            <b>J’écoute…</b>
            <div className="vs-ex">{EXAMPLES.map((x) => <span key={x}>{x}</span>)}</div>
          </div>
        )}
        {(step.k === 'confirm' || step.k === 'done') && (
          <>
            <div className={`vs-ok${step.k === 'done' ? ' saved' : ''}`}>
              <div className="vs-t">{step.k === 'done' ? '✓ Enregistré' : 'Compris · enregistré dans 3 s'}</div>
              <div className="vs-chips">{step.actions.map((a, i) => <span key={i}>{actionLabel(a)}</span>)}</div>
              <div className="vs-act">
                <span>{who} · par la voix</span>
                {step.k === 'confirm' ? (
                  <span className="row" style={{ gap: 6 }}>
                    <button className="btn ghost" onClick={close}>Annuler</button>
                    <button className="btn primary" onClick={() => commit(step)}>Valider</button>
                  </span>
                ) : (
                  <button className="btn ghost" onClick={() => { step.undo(); close() }}>Annuler</button>
                )}
              </div>
              {step.k === 'confirm' && <i className="vs-bar" />}
            </div>
            <div className="vs-said">« {step.text} »</div>
          </>
        )}
        {step.k === 'none' && (
          <div className="vs-listen">
            <b>Pas compris</b>
            <div className="vs-said">{step.text ? `« ${step.text} »` : 'Rien entendu.'}</div>
            <div className="vs-ex">{EXAMPLES.map((x) => <span key={x}>{x}</span>)}</div>
            <div className="row" style={{ gap: 8 }}><button className="btn ghost" onClick={close}>Fermer</button><button className="btn primary" onClick={() => void listen()}><Wave size={16} /> Réessayer</button></div>
          </div>
        )}
        {step.k === 'error' && (
          <div className="vs-listen">
            <b>Micro indisponible</b>
            <div className="muted">{step.msg}</div>
            <div className="row" style={{ gap: 8 }}><button className="btn ghost" onClick={close}>Fermer</button><button className="btn primary" onClick={() => void listen()}><Wave size={16} /> Réessayer</button></div>
          </div>
        )}
      </div>
    </div>
  )
}

/** Bouton micro rond, réutilisé dans le bandeau et l'écran Allaitement. */
export const MicButton = ({ className = '' }: { className?: string }) => (
  <button className={`mic-btn ${className}`} aria-label="Commande vocale" onClick={(e) => { e.stopPropagation(); openVoice() }}><Wave /></button>
)
