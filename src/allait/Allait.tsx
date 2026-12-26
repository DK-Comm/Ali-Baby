import { useBackClose } from '../backStack'
import { useEffect, useState } from 'react'
import { blankFeed, saveFeed, State } from '../store'
import { MicButton } from '../voice/VoiceSheet'
import { breastSecs, dayKey, Feed, fmtDur, fmtMin, hhmm, Latch, latchScore, liveFeeds, Side, stopBreast, tapBreast, withBottles } from '../model'

/** Pendant l'heure qui suit le dernier biberon, la tétée se rattache à la même session (comme dans le bandeau). */
const RECENT_MS = 3600000

const CRIT: { k: keyof Latch; L: string; name: string; o: [string, string, string] }[] = [
  { k: 'l', L: 'L', name: 'Prise du sein', o: ['pas de prise', 'essais répétés, à stimuler', 'bouche grande, lèvres retroussées, succion rythmée'] },
  { k: 'a', L: 'A', name: 'Déglutition audible', o: ['aucune', 'quelques-unes, avec stimulation', 'spontanée et fréquente'] },
  { k: 't', L: 'T', name: 'Type de mamelon', o: ['ombiliqué (rentré)', 'plat', 'saillant'] },
  { k: 'c', L: 'C', name: 'Confort de la mère', o: ['crevasses, saignement, forte douleur', 'rougeur, gêne modérée', 'souple, pas de douleur'] },
  { k: 'h', L: 'H', name: 'Position (aide)', o: ['aide complète', 'un peu d’aide', 'seule'] },
]

const breastTotal = (f: Feed, at = new Date()) => {
  const s = breastSecs(f, at)
  return s.L + s.R
}

function LatchCard({ feed, prevT, onDone }: { feed: Feed; prevT: number | null; onDone: () => void }) {
  useBackClose(true, onDone)
  const [v, setV] = useState<Partial<Latch>>(() => feed.latch ?? (prevT != null ? { t: prevT } : {}))
  const done = CRIT.every((c) => v[c.k] != null)
  const score = done ? latchScore(v as Latch) : null
  return (
    <div className="gq-back" onClick={onDone}>
    <div className="card al-latch al-float" role="dialog" onClick={(e) => e.stopPropagation()}>
      <h2>Comment s’est passée la tétée de {hhmm(feed.ts)} ?</h2>
      {CRIT.map((c) => (
        <div key={c.k} className="lrow">
          <div className="L">{c.L}</div>
          <div>
            <b>{c.name}</b>
            <div className="opts" role="radiogroup" aria-label={c.name}>
              {c.o.map((txt, i) => (
                <button key={i} role="radio" aria-checked={v[c.k] === i} className={v[c.k] === i ? 'on' : ''} onClick={() => setV({ ...v, [c.k]: i })}>
                  <em>{i}</em>
                  {txt}
                </button>
              ))}
            </div>
          </div>
        </div>
      ))}
      <div className="row" style={{ gap: 8, alignItems: 'center' }}>
        <div className="al-score">{score != null ? <><b className="num">{score}</b>/10</> : <span className="muted">{CRIT.filter((c) => v[c.k] == null).length} critère(s) à choisir</span>}</div>
        <button className="btn ghost" onClick={onDone}>Plus tard</button>
        <button
          className="btn primary"
          disabled={!done}
          onClick={() => {
            saveFeed({ ...feed, latch: v as Latch })
            onDone()
          }}
        >
          Enregistrer
        </button>
      </div>
      <div className="note">Repère pour suivre l’évolution, pas un diagnostic. « T » reprend la dernière valeur.</div>
    </div>
    </div>
  )
}

export function Allait({ s }: { s: State }) {
  const sorted = liveFeeds(s.feeds)
  const [tick, setTick] = useState(Date.now())
  const last = sorted[sorted.length - 1]
  // La tétée qui tourne, même si une session plus récente a été notée entre-temps.
  const running = [...sorted].reverse().find((f) => f.breastStart) ?? null
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => setTick(Date.now()), 1000)
    return () => clearInterval(t)
  }, [running])
  const now = new Date(Math.max(tick, Date.now()))
  const [rating, setRating] = useState<string | null>(null)

  const tap = (side: Side) => {
    const at = new Date()
    const recent = running ?? (last && at.getTime() - new Date(last.ts).getTime() < RECENT_MS ? last : null)
    const was = !!recent?.breastStart && recent.breastSide === side
    const f = tapBreast(recent ?? withBottles(blankFeed(at), []), side, at)
    saveFeed(f)
    if (was && !f.latch) setRating(f.id) // fin de tétée : proposer la LATCH si pas encore notée
  }
  const stop = () => {
    if (!running) return
    saveFeed(stopBreast(running, new Date()))
    if (!running.latch) setRating(running.id)
  }

  const nursed = sorted.filter((f) => f.breastMin > 0 || f.breastStart)
  const today = dayKey(now)
  const todays = nursed.filter((f) => dayKey(f.ts) === today)
  const todayMin = todays.reduce((a, f) => a + breastTotal(f, now) / 60, 0)
  const prevT = [...nursed].reverse().find((f) => f.latch)?.latch?.t ?? null
  const rateFeed = rating ? s.feeds[rating] : null
  // Tétée à noter : la dernière non notée, sinon la dernière tout court (pour corriger), même d'un autre jour.
  const done = nursed.filter((f) => !f.breastStart && f.breastMin > 0)
  const toRate = rateFeed ? null : running ?? [...done].reverse().find((f) => !f.latch) ?? done[done.length - 1] ?? null

  // Courbe : score LATCH moyen par jour sur 14 jours
  const days = Array.from({ length: 14 }, (_, i) => dayKey(new Date(now.getTime() - (13 - i) * 86400000)))
  const perDay = days.map((d) => {
    const xs = nursed.filter((f) => dayKey(f.ts) === d && f.latch).map((f) => latchScore(f.latch!))
    const min = nursed.filter((f) => dayKey(f.ts) === d).reduce((a, f) => a + f.breastMin, 0)
    return { d, avg: xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null, n: xs.length, min }
  })
  const scored = nursed.filter((f) => f.latch)
  const lastThree = scored.slice(-3)
  const worry = (lastThree.length === 3 && lastThree.every((f) => latchScore(f.latch!) <= 6)) || (scored.length > 0 && scored[scored.length - 1].latch!.c === 0)
  const secs = running ? breastSecs(running, now) : null
  const maxMin = Math.max(30, ...perDay.map((p) => p.min))

  return (
    <div className="page allait">
      <div className="topbar">
        <div>
          <h1>Allaitement</h1>
          <div className="sub">Aujourd’hui : {todays.length} tétée{todays.length > 1 ? 's' : ''} · {fmtMin(todayMin)}</div>
        </div>
        <MicButton />
      </div>

      <div className="card al-chrono">
        <div className="al-sides">
          {(['L', 'R'] as Side[]).map((side) => {
            const on = running?.breastSide === side
            const t = secs ? secs[side] : 0
            return (
              <button key={side} className={`al-side${on ? ' on' : ''}`} aria-pressed={on} onClick={() => tap(side)}>
                <span>{side === 'L' ? 'Gauche' : 'Droit'}</span>
                <b className="num">{fmtDur(t)}</b>
                <small>{on ? 'appuie pour arrêter' : running ? 'changer de côté' : 'commencer'}</small>
              </button>
            )
          })}
        </div>
        {running ? (
          <div className="al-run">
            <span>Tétée en cours depuis {hhmm(running.breastStart!)} · total <b className="num">{fmtDur(secs!.L + secs!.R)}</b></span>
            <button className="btn primary" onClick={stop}>Fin de tétée</button>
          </div>
        ) : (
          <div className="muted" style={{ fontSize: 13 }}>Même chrono que le bandeau biberon : la tétée se range dans la session de l’heure en cours.</div>
        )}
      </div>

      {rateFeed && <LatchCard key={rateFeed.id} feed={rateFeed} prevT={prevT} onDone={() => setRating(null)} />}
      {!rateFeed && (
        <button className="btn al-rate" disabled={!toRate} onClick={() => toRate && setRating(toRate.id)}>
          {toRate && toRate === running
            ? `${running.latch ? `✎ LATCH ${latchScore(running.latch)}/10 · revoir` : '＋ Noter cette tétée (LATCH)'} · le chrono continue`
            : toRate
              ? `${toRate.latch ? '✎ Revoir' : '＋ Noter'} la tétée de ${dayKey(toRate.ts) === today ? '' : `${toRate.ts.slice(8, 10)}/${toRate.ts.slice(5, 7)} `}${hhmm(toRate.ts)} (LATCH)`
              : 'Échelle LATCH : lance une tétée avec Gauche ou Droit pour pouvoir la noter'}
        </button>
      )}

      {worry && (
        <div className="note warn">Les derniers scores LATCH sont bas ou la tétée fait mal : parlez-en à une consultante en lactation, au CLSC ou à Info-Santé 811.</div>
      )}

      <div className="card">
        <h2>LATCH et temps au sein · 14 jours</h2>
        <div className="al-trend">
          {perDay.map((p) => (
            <div key={p.d} className="al-day" title={`${p.d} · ${p.avg != null ? p.avg.toFixed(1) + '/10' : '—'} · ${p.min}'`}>
              <div className="al-bar min" style={{ height: `${(p.min / maxMin) * 100}%` }} />
              {p.avg != null && <div className="al-dot" style={{ bottom: `${(p.avg / 10) * 100}%` }}>{Math.round(p.avg)}</div>}
              <small>{Number(p.d.slice(8))}</small>
            </div>
          ))}
        </div>
        <div className="muted" style={{ fontSize: 12.5 }}>Barres : minutes au sein par jour · pastilles : score LATCH moyen (/10).</div>
      </div>

      <div className="card">
        <h2>Tétées d’aujourd’hui</h2>
        {todays.length === 0 && <div className="muted">Aucune pour l’instant.</div>}
        {[...todays].reverse().map((f) => {
          const sc = breastSecs(f, now)
          return (
            <div key={f.id} className="al-row">
              <b className="num">{hhmm(f.ts)}</b>
              <span className="muted">G {fmtDur(sc.L)} · D {fmtDur(sc.R)}</span>
              {f.latch ? (
                <button className="al-badge" onClick={() => setRating(f.id)}>{latchScore(f.latch)}/10</button>
              ) : f.breastStart ? (
                <span className="al-badge run">en cours</span>
              ) : (
                <button className="al-badge empty" onClick={() => setRating(f.id)}>LATCH</button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
