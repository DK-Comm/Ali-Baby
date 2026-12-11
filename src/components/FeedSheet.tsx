import { useState } from 'react'
import { Feed, fmtDuration, hhmm } from '../model'
import { dictate } from '../speech'
import { deleteFeed, saveFeed } from '../store'
import { BottleSlider } from './BottleSlider'
import { Wheel } from './Wheel'

const pad = (n: number) => String(n).padStart(2, '0')
const toLocalInput = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const CHECKS: { key: 'urine' | 'stool' | 'vitD' | 'navel'; label: string }[] = [
  { key: 'urine', label: 'Urine' },
  { key: 'stool', label: 'Selle' },
  { key: 'vitD', label: 'Vitamine D' },
  { key: 'navel', label: 'Nombril' },
]

export function FeedSheet({ initial, isNew, lapsMin, onClose }: { initial: Feed; isNew: boolean; lapsMin: number | null; onClose: () => void }) {
  const [f, setF] = useState<Feed>(initial)
  const [temp, setTemp] = useState(initial.tempC != null ? String(initial.tempC).replace('.', ',') : '')
  const [editTime, setEditTime] = useState(false)
  const [rec, setRec] = useState(false)
  const [err, setErr] = useState('')
  const up = (patch: Partial<Feed>) => setF((cur) => ({ ...cur, ...patch }))

  const setMl = (ml: number) => up({ bottleMl: ml })
  const stepPrepared = (delta: number) => {
    const cur = f.preparedMl ?? f.bottleMl
    up({ preparedMl: Math.min(300, Math.max(0, cur + delta)) })
  }

  const mic = async () => {
    setErr('')
    setRec(true)
    try {
      const text = await dictate()
      if (text) up({ notes: f.notes ? `${f.notes.trimEnd()} ${text}` : text })
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setRec(false)
    }
  }

  const save = () => {
    const t = parseFloat(temp.replace(',', '.'))
    const prepared = f.preparedMl != null && f.preparedMl < f.bottleMl ? f.bottleMl : f.preparedMl
    saveFeed({ ...f, tempC: Number.isFinite(t) ? Math.round(t * 10) / 10 : null, preparedMl: f.bottleMl > 0 ? prepared : null })
    onClose()
  }

  return (
    <div className="scrim" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="grab" />
        <div className="row between">
          <div className="stamp">
            <b className="num">{hhmm(f.ts)}</b>
            <span className="muted">
              {isNew ? 'horodaté' : new Date(f.ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
              {lapsMin != null ? ` · laps ${fmtDuration(lapsMin)}` : ''}
            </span>
          </div>
          <button className="btn ghost" onClick={onClose}>Annuler</button>
        </div>
        {editTime ? (
          <input
            className="input"
            type="datetime-local"
            aria-label="Heure du biberon"
            value={toLocalInput(f.ts)}
            max={toLocalInput(new Date().toISOString())}
            onChange={(e) => e.target.value && up({ ts: new Date(e.target.value).toISOString() })}
          />
        ) : (
          <button className="btn ghost" style={{ alignSelf: 'flex-start', padding: '0 4px' }} onClick={() => setEditTime(true)}>
            Corriger l’heure (oubli de saisie)
          </button>
        )}

        <div className="card">
          <h2>Quantité bue</h2>
          <div className="bottle-wrap">
            <BottleSlider value={f.bottleMl} onChange={setMl} />
            <div className="bottle-val">
              <b className="num">{f.bottleMl}</b>
              <span className="muted">ml</span>
              <div className="steps">
                <button className="step" aria-label="Moins 5 ml" onClick={() => setMl(Math.max(0, f.bottleMl - 5))}>−</button>
                <button className="step" aria-label="Plus 5 ml" onClick={() => setMl(Math.min(300, f.bottleMl + 5))}>+</button>
              </div>
            </div>
          </div>
          <div className="row between" style={{ marginTop: 14 }}>
            <span className="muted">
              Préparé : <b style={{ color: 'var(--text)' }}>{f.preparedMl != null ? `${f.preparedMl} ml` : 'non renseigné'}</b>
              {f.preparedMl != null && f.preparedMl > f.bottleMl ? ` · jeté ${f.preparedMl - f.bottleMl} ml` : ''}
            </span>
            <span className="row" style={{ gap: 6 }}>
              <button className="btn" aria-label="Préparé moins 5 ml" onClick={() => stepPrepared(-5)}>−</button>
              <button className="btn" aria-label="Préparé plus 5 ml" onClick={() => stepPrepared(5)}>+</button>
            </span>
          </div>
        </div>

        <div className="grid2">
          <div className="card">
            <h2>Temps sein</h2>
            <Wheel value={f.breastMin} max={90} unit="min" onChange={(v) => up({ breastMin: v })} />
          </div>
          <div className="card">
            <h2>Température</h2>
            <input className="input num" inputMode="decimal" placeholder="36,8" aria-label="Température en degrés Celsius" value={temp} onChange={(e) => setTemp(e.target.value)} />
            <div className="muted" style={{ marginTop: 8 }}>°C · si relevée</div>
          </div>
        </div>

        <div className="checks">
          {CHECKS.map((c) => (
            <button key={c.key} role="checkbox" aria-checked={f[c.key]} className={`check${f[c.key] ? ' on' : ''}`} onClick={() => up({ [c.key]: !f[c.key] })}>
              <span className="box">✓</span>
              {c.label}
            </button>
          ))}
        </div>

        <div className="row">
          <textarea className="input grow" style={{ minHeight: 56 }} placeholder="Observations…" value={f.notes} onChange={(e) => up({ notes: e.target.value })} />
          <button className={`mic${rec ? ' rec' : ''}`} aria-label="Dicter une observation" onClick={mic} disabled={rec}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
          </button>
        </div>
        {err && <div className="note err">{err}</div>}

        <button className="cta" style={{ padding: 16 }} onClick={save}>Enregistrer</button>
        {!isNew && (
          <button
            className="btn danger"
            onClick={() => {
              if (confirm('Supprimer ce biberon ?')) {
                deleteFeed(f.id)
                onClose()
              }
            }}
          >
            Supprimer
          </button>
        )}
      </div>
    </div>
  )
}
