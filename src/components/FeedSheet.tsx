import { useState } from 'react'
import { Bottle, bottlesOf, breastSecs, EXTRA_ML, Feed, fmtDuration, hhmm, withBottles, withBreast, fmtDur } from '../model'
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

interface Props {
  initial: Feed
  isNew: boolean
  lapsMin: number | null
  onClose: () => void
}

export function FeedSheet({ initial, isNew, lapsMin, onClose }: Props) {
  const [f, setF] = useState<Feed>(initial)
  const [bottles, setBottles] = useState<Bottle[]>(() => bottlesOf(initial))
  const [sel, setSel] = useState(() => Math.max(0, bottles.length - 1))
  const [temp, setTemp] = useState(initial.tempC != null ? String(initial.tempC).replace('.', ',') : '')
  const [editTime, setEditTime] = useState(false)
  const [rec, setRec] = useState(false)
  const [err, setErr] = useState('')
  const up = (patch: Partial<Feed>) => setF((cur) => ({ ...cur, ...patch }))
  const upBottle = (patch: Partial<Bottle>) => setBottles((bs) => bs.map((b, i) => (i === sel ? { ...b, ...patch } : b)))

  const secs = breastSecs({ ...f, breastStart: null }, new Date())
  const cur = bottles[sel]
  const rest = cur ? cur.preparedMl - (cur.drunkMl ?? 0) : 0
  const totalDrunk = bottles.reduce((a, b) => a + (b.drunkMl ?? 0), 0)
  const totalRest = bottles.reduce((a, b) => a + (b.drunkMl == null ? 0 : b.preparedMl - b.drunkMl), 0)
  const pending = bottles.some((b) => b.drunkMl == null)

  const addBottle = () => {
    setBottles((bs) => [...bs, { preparedMl: bs.length ? EXTRA_ML : 90, drunkMl: null, ...(bs.length ? { ts: new Date().toISOString() } : {}) }])
    setSel(bottles.length)
  }
  const removeBottle = () => {
    setBottles((bs) => bs.filter((_, i) => i !== sel))
    setSel(Math.max(0, sel - 1))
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
    const kept = bottles.filter((b) => b.preparedMl > 0)
    saveFeed(withBottles({ ...f, tempC: Number.isFinite(t) ? Math.round(t * 10) / 10 : null }, kept))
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

        <div className="checks">
          {CHECKS.map((c) => (
            <button key={c.key} role="checkbox" aria-checked={f[c.key]} className={`check${f[c.key] ? ' on' : ''}`} onClick={() => up({ [c.key]: !f[c.key] })}>
              <span className="box">✓</span>
              {c.label}
            </button>
          ))}
        </div>

        {secs.R === 0 ? (
          <div className="card">
            <h2>Sein (minutes)</h2>
            <Wheel value={Math.round(secs.L / 60)} max={60} unit="'" onChange={(v) => setF((c) => withBreast(c, v * 60, 0))} />
          </div>
        ) : (
        <div className="grid2">
          <div className="card">
            <h2>Sein gauche</h2>
            <Wheel value={Math.round(secs.L / 60)} max={60} unit="min" onChange={(v) => setF((c) => withBreast(c, v * 60, breastSecs(c, new Date(c.ts)).R))} />
          </div>
          <div className="card">
            <h2>Sein droit</h2>
            <Wheel value={Math.round(secs.R / 60)} max={60} unit="min" onChange={(v) => setF((c) => withBreast(c, breastSecs(c, new Date(c.ts)).L, v * 60))} />
          </div>
        </div>
        )}
        <div className="note">Temps total au sein : <b>{fmtDur(secs.L + secs.R)}</b></div>
        <label className="field">
          <span>Température (°C), si relevée</span>
          <input className="input num" inputMode="decimal" placeholder="36,8" aria-label="Température en degrés Celsius" value={temp} onChange={(e) => setTemp(e.target.value)} />
        </label>

        <div className="row">
          <textarea className="input grow" style={{ minHeight: 56 }} placeholder="Observations…" value={f.notes} onChange={(e) => up({ notes: e.target.value })} />
          <button className={`mic${rec ? ' rec' : ''}`} aria-label="Dicter une observation" onClick={mic} disabled={rec}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
          </button>
        </div>
        <div className="card">
          <div className="pills" role="tablist" aria-label="Biberons de la session">
            {bottles.map((b, i) => (
              <button key={i} role="tab" aria-selected={i === sel} className={`pill${i === sel ? ' on' : ''}`} onClick={() => setSel(i)}>
                {i === 0 ? 'Biberon' : `Complément ${i}`}
                <small>{b.drunkMl == null ? `${b.preparedMl} ml · à noter` : `${b.drunkMl} / ${b.preparedMl} ml`}</small>
              </button>
            ))}
            <button className="pill add" onClick={addBottle}>{bottles.length ? '+ Complément' : '+ Biberon'}</button>
          </div>

          {cur ? (
            <>
              <div className="bottle-wrap">
                <BottleSlider
                  size="lg"
                  prepared={cur.preparedMl}
                  rest={rest}
                  onPrepared={(ml) => upBottle({ preparedMl: ml, drunkMl: cur.drunkMl == null ? null : Math.max(0, ml - Math.min(rest, ml)) })}
                  onRest={(ml) => upBottle({ drunkMl: cur.preparedMl - ml })}
                />
                <div className="readout">
                  <div className="ro"><i className="knob a" /><span>Préparé</span><b className="num">{cur.preparedMl} ml</b></div>
                  <div className="ro"><i className="knob b" /><span>Reste non bu</span><b className="num">{cur.drunkMl == null ? '—' : `${rest} ml`}</b></div>
                  <div className="ro total"><span>Bu</span><b className="num">{cur.drunkMl == null ? 'à noter' : `${cur.drunkMl} ml`}</b></div>
                  <button className="btn" onClick={() => upBottle({ drunkMl: cur.preparedMl })}>Tout bu</button>
                  {(bottles.length > 1 || !isNew) && <button className="btn danger" onClick={removeBottle}>Retirer</button>}
                </div>
              </div>
              <div className="muted" style={{ marginTop: 10 }}>
                Fais glisser le rond bleu pour la quantité préparée, le rond foncé jusqu’au niveau qui reste dans le biberon.
              </div>
            </>
          ) : (
            <div className="muted" style={{ marginTop: 10 }}>Tétée sans biberon. Ajoute un biberon si besoin.</div>
          )}
          {bottles.length > 1 && (
            <div className="note" style={{ marginTop: 10 }}>
              Session : <b>{totalDrunk} ml bus</b> en {bottles.length} biberons · {totalRest} ml jetés{pending ? ' · un biberon reste à noter' : ''}
            </div>
          )}
        </div>

        {err && <div className="note err">{err}</div>}

        <button className="cta" style={{ padding: 16 }} onClick={save}>Enregistrer</button>
        {!isNew && (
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
        )}
      </div>
    </div>
  )
}
