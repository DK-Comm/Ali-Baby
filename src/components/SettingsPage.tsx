import { ageDays, DEFAULT_DOSE_TABLE, DoseStep, fmtAge, recommendedMl } from '../model'
import { useEffect, useState } from 'react'
import { exportXlsx } from '../exportXlsx'
import { liveFeeds, newId } from '../model'
import { onSheetStatus, pushSheet, sheetStatus } from '../sheets'
import { logout, saveSettings, setLeadMin, setReminders, State, syncNow } from '../store'

export function SettingsPage({ s }: { s: State }) {
  const st = s.settings
  const now = new Date()
  const reco = recommendedMl(st, now)
  const setStep = (i: number, patch: Partial<DoseStep>) =>
    saveSettings({ doseTable: st.doseTable.map((d, j) => (j === i ? { ...d, ...patch } : d)) })
  const [sheet, setSheet] = useState(sheetStatus)
  useEffect(() => onSheetStatus(() => setSheet(sheetStatus())), [])
  const sorted = liveFeeds(s.feeds)
  const setSheetUrl = (url: string) => saveSettings({ sheetUrl: url.trim(), sheetKey: st.sheetKey || `${newId()}-${newId()}` })
  const num = (v: string) => Math.max(0, Math.round(Number(v) || 0))

  return (
    <div className="page">
      <div className="topbar"><h1>Réglages</h1></div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2>Bébé</h2>
        <label className="field">
          <span>Prénom</span>
          <input className="input" value={st.babyName} onChange={(e) => saveSettings({ babyName: e.target.value })} />
        </label>
        <label className="field">
          <span>Date de naissance</span>
          <input className="input" type="date" max={now.toISOString().slice(0, 10)} value={st.birthDate} onChange={(e) => saveSettings({ birthDate: e.target.value })} />
        </label>
        {st.birthDate && <div className="muted">Âge : {fmtAge(ageDays(st.birthDate, now))}</div>}
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2>Intervalle entre biberons</h2>
        <div className="seg">
          {[120, 150, 180, 210, 240].map((m) => (
            <button key={m} className={st.intervalMin === m ? 'on' : ''} onClick={() => saveSettings({ intervalMin: m })}>
              {Math.floor(m / 60)} h{m % 60 ? ` ${m % 60}` : ''}
            </button>
          ))}
        </div>
        <label className="field">
          <span>Valeur libre (minutes)</span>
          <input className="input num" type="number" inputMode="numeric" min={30} max={480} step={5} value={st.intervalMin} onChange={(e) => saveSettings({ intervalMin: Math.min(480, Math.max(30, num(e.target.value))) })} />
        </label>
        <div className="muted">Sert au calcul du prochain biberon et de l’alarme.</div>
        <div className="row between">
          <span>
            <b>Avance de l’alarme : {s.leadMin} min</b>
            <div className="muted">Temps de préparation. Propre à ce téléphone, mémorisé d’une fois sur l’autre.</div>
          </span>
          <span className="row" style={{ gap: 6 }}>
            <button className="step sm" aria-label="Avance moins 5 minutes" disabled={s.leadMin <= 0} onClick={() => setLeadMin(s.leadMin - 5)}>−</button>
            <button className="step sm" aria-label="Avance plus 5 minutes" disabled={s.leadMin >= 60} onClick={() => setLeadMin(s.leadMin + 5)}>+</button>
          </span>
        </div>
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h2>Rappels avant le biberon</h2>
        <button role="checkbox" aria-checked={s.reminders} className={`check${s.reminders ? ' on' : ''}`} onClick={() => setReminders(!s.reminders)}>
          <span className="box">✓</span>
          4 notifications : 15, 10, 5 min avant, puis à l’heure
        </button>
        <div className="muted">Réglage propre à ce téléphone. L’alarme de préparation ({s.leadMin} min avant) sonne dans tous les cas.</div>
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2>Dose quotidienne recommandée</h2>
        <div className="seg">
          <button className={st.doseMode === 'age' ? 'on' : ''} onClick={() => saveSettings({ doseMode: 'age' })}>Selon l’âge</button>
          <button className={st.doseMode === 'poids' ? 'on' : ''} onClick={() => saveSettings({ doseMode: 'poids' })}>Selon le poids</button>
        </div>
        <div className="muted">Aujourd’hui : <b style={{ color: 'var(--text)' }}>{reco ? `${reco} ml / 24 h` : 'non calculable'}</b></div>
        {st.doseMode === 'poids' ? (
          <label className="field">
            <span>Poids actuel (grammes) — règle d’Appert : poids ÷ 10 + 250 ml</span>
            <input className="input num" type="number" inputMode="numeric" placeholder="4200" value={st.weightG ?? ''} onChange={(e) => saveSettings({ weightG: num(e.target.value) || null })} />
          </label>
        ) : (
          <>
            {st.doseTable.map((d, i) => (
              <div key={i} className="row">
                <span className="muted" style={{ width: 62 }}>à partir de</span>
                <input className="input num" style={{ width: 74 }} type="number" inputMode="numeric" aria-label="Âge en jours" value={d.fromDay} onChange={(e) => setStep(i, { fromDay: num(e.target.value) })} />
                <span className="muted">j →</span>
                <input className="input num grow" type="number" inputMode="numeric" aria-label="Millilitres par jour" value={d.ml} onChange={(e) => setStep(i, { ml: num(e.target.value) })} />
                <span className="muted">ml</span>
                <button className="btn danger" aria-label="Supprimer le palier" onClick={() => saveSettings({ doseTable: st.doseTable.filter((_, j) => j !== i) })}>×</button>
              </div>
            ))}
            <div className="row">
              <button className="btn grow" onClick={() => saveSettings({ doseTable: [...st.doseTable, { fromDay: (st.doseTable[st.doseTable.length - 1]?.fromDay ?? 0) + 30, ml: st.doseTable[st.doseTable.length - 1]?.ml ?? 600 }] })}>+ Palier</button>
              <button className="btn" onClick={() => saveSettings({ doseTable: DEFAULT_DOSE_TABLE })}>Valeurs par défaut</button>
            </div>
          </>
        )}
        <div className="note">Repères indicatifs pour un allaitement au biberon exclusif. Ajuste les paliers selon les consignes de votre pédiatre ou sage-femme : ce sont elles qui font foi.</div>
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h2>Tableur Google</h2>
        <label className="field">
          <span>URL de l’application Web du script (se termine par /exec)</span>
          <input className="input" autoCapitalize="off" autoCorrect="off" placeholder="https://script.google.com/macros/s/…/exec" value={st.sheetUrl} onChange={(e) => setSheetUrl(e.target.value)} />
        </label>
        <div className="muted">
          Une fois reliée, l’appli remplit le tableur toute seule après chaque saisie. Ce réglage est partagé avec l’autre parent.
        </div>
        {st.sheetUrl && sheet.at && (
          <div className={`note${sheet.ok ? '' : ' err'}`}>
            {sheet.ok ? 'Dernier envoi' : 'Échec de l’envoi'} le {new Date(sheet.at).toLocaleString('fr-FR')} : {sheet.message}
          </div>
        )}
        <div className="row">
          {st.sheetUrl && <button className="btn grow" onClick={() => void pushSheet(sorted, st, true)}>Envoyer maintenant</button>}
          <button className="btn grow" disabled={!sorted.length} onClick={() => void exportXlsx(sorted, st)}>Sauvegarde .xlsx</button>
        </div>
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h2>Compte et synchronisation</h2>
        <div className="muted">Connecté : <b style={{ color: 'var(--text)' }}>{s.profile?.name}</b>{s.profile?.token ? ` · ${s.profile.owner}/${s.profile.repo}` : ' · mode local, sans partage'}</div>
        {s.sync.lastAt && <div className="muted">Dernière synchro : {new Date(s.sync.lastAt).toLocaleString('fr-FR')}</div>}
        {s.sync.error && <div className="note err">{s.sync.error}</div>}
        <div className="row">
          {s.profile?.token && <button className="btn grow" onClick={() => void syncNow()}>Synchroniser</button>}
          <button className="btn danger grow" onClick={() => confirm('Se déconnecter ? Les données restent sur ce téléphone.') && logout()}>Changer d’utilisateur</button>
        </div>
      </div>
    </div>
  )
}
