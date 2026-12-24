import { useBackClose } from '../backStack'
import { useEffect, useState } from 'react'
import { deleteDiaper, newDiaper, saveDiaper, State } from '../store'
import { Feed, hhmm } from '../model'
import { COLORS, Diaper, multiHas, multiList, multiToggle, fmtHours, fmtSince, RELIABLE_N, SIZES, stoolStats, TEXTURES, URINE_COLORS, URINE_SIZES } from './model'

const pad = (n: number) => String(n).padStart(2, '0')
const toLocal = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
const kindOf = (d: Diaper) => (d.pee && d.poo ? 'both' : d.poo ? 'poo' : 'pee')

/** Fiche de la couche : type, détails de la selle, heure. La couche est déjà enregistrée ; chaque appui la met à jour. */
export function DiaperSheet({ d, onClose }: { d: Diaper; onClose: () => void }) {
  useBackClose(true, onClose)
  const set = (p: Partial<Diaper>) => saveDiaper({ ...d, ...p })
  const alerts = COLORS.filter((c) => multiHas(d.color, c.id)).map((c) => c.alert)
  return (
    <div className="vs-veil" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="vs-sheet dp-sheet" role="dialog" aria-label="Couche">
        <div className="dp-head">
          <b>Couche</b>
          <input className="input dp-time" type="datetime-local" aria-label="Heure de la couche" value={toLocal(d.ts)} max={toLocal(new Date().toISOString())} onChange={(e) => e.target.value && set({ ts: new Date(e.target.value).toISOString() })} />
        </div>
        <div className="dp-kinds" role="radiogroup" aria-label="Type">
          {([['pee', '💧', 'Pipi'], ['poo', '💩', 'Caca'], ['both', '💧💩', 'Les deux']] as const).map(([k, i, l]) => (
            <button key={k} role="radio" aria-checked={kindOf(d) === k} className={kindOf(d) === k ? 'on' : ''} onClick={() => set({ pee: k !== 'poo', poo: k !== 'pee' })}>
              <i>{i}</i>
              {l}
            </button>
          ))}
        </div>
        {d.pee && (
          <>
            <div className="dp-lbl">Urine : couleur</div>
            <div className="dp-chips">
              {URINE_COLORS.map((c) => (
                <button key={c.id} className={d.urineColor === c.id ? 'on' : ''} aria-pressed={d.urineColor === c.id} onClick={() => set({ urineColor: d.urineColor === c.id ? null : c.id })}>
                  <i className="dp-dot" style={{ background: c.css }} />
                  {c.label}
                </button>
              ))}
            </div>
            <div className="dp-lbl">Urine : quantité</div>
            <div className="dp-chips">
              {URINE_SIZES.map((c) => (
                <button key={c.id} className={d.urineSize === c.id ? 'on' : ''} aria-pressed={d.urineSize === c.id} onClick={() => set({ urineSize: d.urineSize === c.id ? null : c.id })}>{c.label}</button>
              ))}
            </div>
            {d.urineColor === 'foncee' && <div className="note warn">Urine foncée : surveille l’hydratation. Si les couches restent peu mouillées, appelez Info-Santé 811.</div>}
          </>
        )}
        {d.poo && (
          <>
            <div className="dp-lbl">Couleur <small className="muted">· plusieurs possibles</small></div>
            <div className="dp-chips">
              {COLORS.map((c) => (
                <button key={c.id} className={multiHas(d.color, c.id) ? 'on' : ''} aria-pressed={multiHas(d.color, c.id)} onClick={() => set({ color: multiToggle(d.color, c.id) })}>
                  <i className="dp-dot" style={{ background: c.css }} />
                  {c.label}
                </button>
              ))}
            </div>
            <div className="dp-lbl">Texture <small className="muted">· plusieurs possibles</small></div>
            <div className="dp-chips">
              {TEXTURES.map((c) => (
                <button key={c.id} className={multiHas(d.texture, c.id) ? 'on' : ''} aria-pressed={multiHas(d.texture, c.id)} onClick={() => set({ texture: multiToggle(d.texture, c.id) })}>{c.label}</button>
              ))}
            </div>
            <div className="dp-lbl">Quantité</div>
            <div className="dp-chips">
              {SIZES.map((c) => (
                <button key={c.id} className={d.size === c.id ? 'on' : ''} aria-pressed={d.size === c.id} onClick={() => set({ size: d.size === c.id ? null : c.id })}>{c.label}</button>
              ))}
            </div>
            {alerts.includes('urgent') && <div className="note warn">Selles rouges ou noires : elles peuvent contenir du sang. Appelez Info-Santé 811.</div>}
            {alerts.includes('consult') && <div className="note warn">Selles décolorées (blanches, grises ou beiges) : consultez rapidement un médecin (Guide p. 281).</div>}
          </>
        )}
        <div className="row" style={{ gap: 8 }}>
          <button className="btn danger" onClick={() => { deleteDiaper(d.id); onClose() }}>Supprimer</button>
          <button className="cta grow" onClick={onClose}>OK</button>
        </div>
      </div>
    </div>
  )
}

/** Carte d'accueil : un appui note la couche à la minute, puis la fiche s'ouvre pour les détails (facultatifs). */
export function DiaperCard({ s, sorted, now }: { s: State; sorted: Feed[]; now: Date }) {
  const [open, setOpen] = useState<string | null>(null)
  const diapers = Object.values(s.diapers ?? {})
  const st = stoolStats(diapers, sorted, now)
  const add = (pee: boolean, poo: boolean) => {
    const d = newDiaper(pee, poo)
    saveDiaper(d)
    navigator.vibrate?.(25)
    setOpen(d.id)
  }
  const cur = open ? s.diapers?.[open] : null
  const last = diapers.filter((d) => !d.deleted).sort((a, b) => b.ts.localeCompare(a.ts))[0]
  return (
    <>
      <h2>Couches</h2>
      <div className="dp-quick">
        <button onClick={() => add(true, false)}>💧 Pipi</button>
        <button onClick={() => add(false, true)}>💩 Caca</button>
        <button onClick={() => add(true, true)}>💧💩 Les deux</button>
      </div>
      <div className="muted dp-sum">
        {st.last != null ? `Dernière selle il y a ${fmtSince(now.getTime() - st.last)}` : 'Aucune selle notée'} · {st.wetToday} couche{st.wetToday > 1 ? 's' : ''} mouillée{st.wetToday > 1 ? 's' : ''} aujourd’hui
        {last && (
          <>
            {' · '}
            <button className="dp-link" onClick={() => setOpen(last.id)}>dernière {hhmm(last.ts)} ✎</button>
          </>
        )}
      </div>
      {cur && !cur.deleted && <DiaperSheet d={cur} onClose={() => setOpen(null)} />}
    </>
  )
}

/** Carte Stats « Selles » (14 derniers jours). */
export function StoolCard({ s, sorted, now }: { s: State; sorted: Feed[]; now: Date }) {
  const diapers = Object.values(s.diapers ?? {}).filter((d) => !d.deleted)
  const st = stoolStats(diapers, sorted, now)
  const max = Math.max(1, ...st.byHour)
  const from = now.getTime() - 14 * 86400000
  const pos = (t: number) => `${((t - from) / (now.getTime() - from)) * 100}%`
  const poo = diapers.filter((d) => d.poo && new Date(d.ts).getTime() >= from)
  const pees = diapers.filter((d) => d.pee && new Date(d.ts).getTime() >= from)
  const meals = sorted.filter((f) => new Date(f.ts).getTime() >= from)
  const sizeH = (z?: string | null) => (z === 'grosse' ? 95 : z === 'petite' ? 45 : 70)
  const day = (t: number) => new Date(t).toLocaleDateString('fr-CA', { day: 'numeric', month: 'numeric' }).replace(/^(\d+)-(\d+)$/, '$2/$1')
  return (
    <>
      <h2>Selles et couches · 14 jours</h2>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <div className="big num">{st.last != null ? fmtSince(now.getTime() - st.last) : '—'}</div>
          <div className="muted">depuis la dernière selle</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="big num">{st.wetPerDay != null ? st.wetPerDay.toFixed(1).replace('.', ',') : st.wetToday}</div>
          <div className="muted">{st.wetPerDay != null ? 'couches mouillées / jour (7 j)' : 'mouillées aujourd’hui'}</div>
        </div>
      </div>
      {st.wetPerDay != null && st.wetPerDay < 6 && <div className="note warn" style={{ marginTop: 8 }}>Moins de 6 couches mouillées par jour en moyenne : vérifiez que chaque couche est notée. Si c’est réel, appelez Info-Santé 811.</div>}
      <div className="st-tl" aria-label="Frise des selles et pipis">
        {meals.filter((f) => f.stool).map((f) => <i key={f.id} className="m" style={{ left: pos(new Date(f.ts).getTime()), ...(f.stoolInfo?.color && { background: COLORS.find((c) => c.id === multiList(f.stoolInfo?.color)[0])?.css, height: `${sizeH(f.stoolInfo?.size)}%` }) }} title={`selle (case du repas) ${hhmm(f.ts)}`} />)}
        {meals.filter((f) => f.urine).map((f) => <i key={'mu' + f.id} className="u" style={{ left: pos(new Date(f.ts).getTime()) }} />)}
        {pees.map((d) => <i key={'u' + d.id} className="u" style={{ left: pos(new Date(d.ts).getTime()) }} />)}
        {poo.map((d) => <i key={d.id} className="p" style={{ left: pos(new Date(d.ts).getTime()), height: `${sizeH(d.size)}%`, background: COLORS.find((c) => c.id === multiList(d.color)[0])?.css }} />)}
      </div>
      <div className="st-x"><span>{day(from)}</span><span>{day(from + 7 * 86400000)}</span><span>aujourd’hui</span></div>
      <div className="muted" style={{ fontSize: 12 }}>Barres : selles notées (couleur et hauteur = la selle) · hachurées : case « Selle » d’un repas · bleues : pipis</div>
      <div className="dp-lbl" style={{ marginTop: 10 }}>Quand fait-elle caca ? (heure)</div>
      <div className="st-heat">
        {st.byHour.map((n, i) => (
          <div key={i} style={{ background: `rgba(201,145,58,${0.08 + (n / max) * 0.7})` }} title={`${n} selle(s)`}>
            <b>{n}</b>
            <small>{i * 3}h</small>
          </div>
        ))}
      </div>
      <div className="kv"><span>Écart habituel entre selles</span><b>{st.typicalH ? `${fmtHours(st.typicalH[0])} – ${fmtHours(st.typicalH[1])}` : '—'}</b></div>
      <div className="kv"><span>Délai après le début d’une prise</span><b>{st.afterIntakeMin != null ? `≈ ${Math.round(st.afterIntakeMin)} min (${Math.round((st.afterIntakeShare ?? 0) * 100)} % dans l’heure)` : '—'}</b></div>
      <div className="kv"><span>Selles sur 14 jours</span><b>{st.count} · dont {st.timed} à l’heure</b></div>
      <div className="pred-box">
        {st.next ? (
          <>🔮 Prochaine selle probable : <b>{hhmm(new Date(st.next[0]).toISOString())} – {new Date(st.next[1]).toDateString() === now.toDateString() ? '' : 'demain '}{hhmm(new Date(st.next[1]).toISOString())}</b></>
        ) : (
          <>🔮 Prévision dès 4 selles notées.</>
        )}
        <div className="muted">{st.reliable ? 'Fondée sur les dernières selles notées à l’heure.' : `Fiable à partir de ~${RELIABLE_N} selles notées avec le bouton Couche (${st.timed} pour l’instant).`}</div>
      </div>
    </>
  )
}

// ---------- Depuis le cadran : choix rapide, sur n'importe quel écran ----------
const bus = new EventTarget()
export const openDiaper = () => bus.dispatchEvent(new Event('open'))

export function DiaperQuick({ s, sorted }: { s: State; sorted: Feed[] }) {
  const [open, setOpen] = useState(false)
  const [id, setId] = useState<string | null>(null)
  useEffect(() => {
    const on = () => {
      setId(null)
      setOpen(true)
    }
    bus.addEventListener('open', on)
    return () => bus.removeEventListener('open', on)
  }, [])
  useBackClose(open && !id, () => setOpen(false))
  if (!open) return null
  const cur = id ? s.diapers?.[id] : null
  if (cur && !cur.deleted) return <DiaperSheet d={cur} onClose={() => setOpen(false)} />
  const add = (pee: boolean, poo: boolean) => {
    const d = newDiaper(pee, poo)
    saveDiaper(d)
    navigator.vibrate?.(25)
    setId(d.id)
  }
  const now = new Date()
  const st = stoolStats(Object.values(s.diapers ?? {}), sorted, now)
  return (
    <div className="vs-veil" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div className="vs-sheet dp-sheet" role="dialog" aria-label="Nouvelle couche">
        <div className="dp-head"><b>Nouvelle couche</b><span className="muted">{hhmm(now.toISOString())}</span></div>
        <div className="dp-kinds">
          <button onClick={() => add(true, false)}><i>💧</i>Pipi</button>
          <button onClick={() => add(false, true)}><i>💩</i>Caca</button>
          <button onClick={() => add(true, true)}><i>💧💩</i>Les deux</button>
        </div>
        <div className="muted dp-sum">{st.last != null ? `Dernière selle il y a ${fmtSince(now.getTime() - st.last)}` : 'Aucune selle notée'} · {st.wetToday} mouillée{st.wetToday > 1 ? 's' : ''} aujourd’hui</div>
        <button className="btn" onClick={() => setOpen(false)}>Annuler</button>
      </div>
    </div>
  )
}
