import { useBackClose } from '../backStack'
import { DEFAULT_DOSE_TABLE, DEFAULT_WARM_TABLE, DoseStep, fmtAgeExact, fmtDur, recommendedMl, warmSec, WarmStep } from '../model'
import { useEffect, useRef, useState } from 'react'
import { exportXlsx } from '../exportXlsx'
import { AlarmCheck } from './AlarmCheck'
import { UpdateCard } from './UpdateCard'
import { aiKey, aiModel, AiModel, AI_MODELS, setAiKey, setAiModel } from '../guide/ai'
import { liveMeasures } from '../growth/model'
import { liveFeeds, newId } from '../model'
import { onSheetStatus, pushSheet, sheetStatus } from '../sheets'
import { setSkin, connectGithub, disconnectGithub, logout, resetData, saveSettings, setReminders, State, syncNow } from '../store'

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
  const [reset, setReset] = useState<0 | 1 | 2>(0)
  useBackClose(reset > 0, () => setReset(0))
  const linked = !!s.profile?.token
  const [ghRepo, setGhRepo] = useState(linked ? `${s.profile!.owner}/${s.profile!.repo}` : 'DK-Comm/ali-baby-data')
  const [ghToken, setGhToken] = useState('')
  const [ghBusy, setGhBusy] = useState(false)
  const [ghMsg, setGhMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const connect = async () => {
    setGhMsg(null)
    const [owner, repo] = ghRepo.trim().replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, '').split('/')
    const token = ghToken.trim() || s.profile?.token || ''
    if (!owner || !repo) return setGhMsg({ ok: false, text: 'Indique le dépôt sous la forme propriétaire/nom.' })
    if (!token) return setGhMsg({ ok: false, text: 'Colle le jeton d’accès GitHub.' })
    setGhBusy(true)
    try {
      await connectGithub(owner, repo, token)
      setGhToken('')
      setGhMsg({ ok: true, text: `Connecté à ${owner}/${repo}. Les données de ce téléphone sont synchronisées.` })
    } catch (e) {
      setGhMsg({ ok: false, text: (e as Error).message })
    } finally {
      setGhBusy(false)
    }
  }
  const nMeasures = liveMeasures(s.measures).length
  const lastWeight = [...liveMeasures(s.measures)].reverse().find((m) => m.weightG) ?? null
  const num = (v: string) => Math.max(0, Math.round(Number(v) || 0))
  // Sections : un bouton par section ; un appui ouvre la section en fenêtre flottante (une seule à la fois).
  const [open1, setOpen1] = useState<string | null>(null)
  const openSec = open1 ? [open1] : []
  const close = () => setOpen1(null)
  useBackClose(open1 != null, close)
  useEffect(() => {
    document.documentElement.classList.toggle('dock-float', open1 != null)
    return () => document.documentElement.classList.remove('dock-float')
  }, [open1])
  const pageRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    pageRef.current?.querySelectorAll<HTMLElement>(':scope > .card').forEach((c) => {
      const t = c.querySelector(':scope > h2')?.textContent ?? ''
      c.classList.add('fold-card')
      c.classList.toggle('folded', !openSec.includes(t))
      c.querySelector(':scope > h2')?.setAttribute('aria-expanded', String(openSec.includes(t)))
    })
  })
  const onFold = (e: React.MouseEvent) => {
    const h = (e.target as HTMLElement).closest('h2')
    if (!h || h.parentElement?.parentElement !== pageRef.current) return
    const t = h.textContent ?? ''
    setOpen1((o) => (o === t ? null : t))
  }

  return (
    <div className="page settings-page" ref={pageRef} onClick={onFold}>
      <div className="topbar"><h1>Réglages</h1></div>
      {open1 && <div className="set-veil" onClick={(e) => { e.stopPropagation(); close() }} />}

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
        <label className="field">
          <span>Heure de naissance (pour l’âge à la minute près)</span>
          <input className="input" type="time" value={st.birthTime} onChange={(e) => saveSettings({ birthTime: e.target.value })} />
        </label>
        {st.birthDate && <div className="muted">Âge : {fmtAgeExact(st.birthDate, st.birthTime, now)}</div>}
        <div className="field">
          <span>Sexe (pour les courbes de croissance OMS)</span>
          <div className="seg" role="radiogroup" aria-label="Sexe">
            <button role="radio" aria-checked={st.sex === 'F'} className={st.sex === 'F' ? 'on' : ''} onClick={() => saveSettings({ sex: 'F' })}>Fille</button>
            <button role="radio" aria-checked={st.sex === 'M'} className={st.sex === 'M' ? 'on' : ''} onClick={() => saveSettings({ sex: 'M' })}>Garçon</button>
          </div>
        </div>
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
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h2>Rappels avant le biberon</h2>
        {s.reminders.length === 0 && <div className="muted">Aucun rappel : pas de notification.</div>}
        {s.reminders.map((m, i) => {
          const change = (v: number) => setReminders(s.reminders.map((x, j) => (j === i ? v : x)))
          return (
            <div key={m} className="row between reminder">
              <span><b>{m ? `${m} min avant` : 'À l’heure du biberon'}</b></span>
              <span className="row" style={{ gap: 6 }}>
                <button className="step sm" aria-label={`Rappel ${m} min : 5 minutes de moins`} disabled={m <= 0} onClick={() => change(m - 5)}>−</button>
                <button className="step sm" aria-label={`Rappel ${m} min : 5 minutes de plus`} disabled={m >= 120} onClick={() => change(m + 5)}>+</button>
                <button className="step sm" aria-label={`Supprimer le rappel ${m} min`} onClick={() => setReminders(s.reminders.filter((_, j) => j !== i))}>×</button>
              </span>
            </div>
          )
        })}
        {s.reminders.length < 6 && (
          <button className="btn" onClick={() => setReminders([...s.reminders, (s.reminders.length ? Math.max(...s.reminders) : 0) + 5])}>+ Ajouter un rappel</button>
        )}
        <div className="muted">Une notification par rappel. L’alarme sonore (biberon − temps de préparation) se règle sur l’accueil, carte « Alarme et rappels ». Réglages propres à ce téléphone : chaque parent a les siens.</div>
      </div>

      <AlarmCheck />
      <UpdateCard />

      <WarmCard table={st.warmTable ?? DEFAULT_WARM_TABLE} />
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2>Dose quotidienne recommandée</h2>
        <div className="seg">
          <button className={st.doseMode === 'age' ? 'on' : ''} onClick={() => saveSettings({ doseMode: 'age' })}>Selon l’âge</button>
          <button className={st.doseMode === 'poids' ? 'on' : ''} onClick={() => saveSettings({ doseMode: 'poids' })}>Selon le poids</button>
        </div>
        <div className="muted">Aujourd’hui : <b style={{ color: 'var(--text)' }}>{reco ? `${reco} ml / 24 h` : 'non calculable'}</b></div>
        {st.doseMode === 'poids' ? (
          lastWeight ? (
            <div className="note">
              Dernière pesée (onglet Poids) : <b>{(lastWeight.weightG! / 1000).toFixed(3).replace('.', ',')} kg</b> le {new Date(`${lastWeight.date}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}.
              <br />Règle d’Appert : poids ÷ 10 + 250 ml. La dose suit automatiquement chaque nouvelle pesée.
            </div>
          ) : (
            <label className="field">
              <span>Poids actuel (grammes) — règle d’Appert : poids ÷ 10 + 250 ml. Sera repris automatiquement dès la première pesée dans l’onglet Poids.</span>
              <input className="input num" type="number" inputMode="numeric" placeholder="4200" value={st.weightG ?? ''} onChange={(e) => saveSettings({ weightG: num(e.target.value) || null })} />
            </label>
          )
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
          {st.sheetUrl && <button className="btn grow" onClick={() => void pushSheet(sorted, st, liveMeasures(s.measures), true, Object.values(s.diapers ?? {}))}>Envoyer maintenant</button>}
          <button className="btn grow" disabled={!sorted.length} onClick={() => void exportXlsx(sorted, st)}>Sauvegarde .xlsx</button>
        </div>
      </div>

      <SkinCard s={s} />

      <AiCard />

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h2>Partage GitHub</h2>
        <div className="row" style={{ gap: 8 }}>
          <span className={`dot ${linked ? (s.sync.status === 'error' ? 'err' : s.sync.status === 'offline' ? 'off' : '') : 'off'}`} />
          <span>
            {linked ? <>Relié à <b>{s.profile!.owner}/{s.profile!.repo}</b></> : <>Mode local : les données restent sur ce téléphone, <b>sans partage</b>.</>}
          </span>
        </div>
        {linked && s.sync.lastAt && <div className="muted">Dernière synchro : {new Date(s.sync.lastAt).toLocaleString('fr-FR')}</div>}
        {linked && s.sync.error && <div className="note err">{s.sync.error}</div>}
        <label className="field">
          <span>Dépôt GitHub privé des données (propriétaire/nom)</span>
          <input className="input" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={ghRepo} onChange={(e) => setGhRepo(e.target.value)} />
        </label>
        <label className="field">
          <span>Jeton d’accès GitHub{linked ? ' (laisser vide pour garder le jeton actuel)' : ''}</span>
          <input className="input" type="password" autoComplete="off" placeholder={linked ? '•••••••• jeton enregistré' : 'github_pat_…'} value={ghToken} onChange={(e) => setGhToken(e.target.value)} />
        </label>
        <div className="muted">Le jeton reste sur ce téléphone. À créer sur GitHub → Settings → Developer settings → Fine-grained tokens, limité à ce seul dépôt, permission « Contents : Read and write ». Chaque parent crée le sien.</div>
        {ghMsg && <div className={`note${ghMsg.ok ? '' : ' err'}`}>{ghMsg.text}</div>}
        <div className="row">
          <button className="btn primary grow" disabled={ghBusy} onClick={() => void connect()}>{ghBusy ? 'Connexion…' : linked ? 'Mettre à jour' : 'Connecter'}</button>
          {linked && <button className="btn grow" onClick={() => void syncNow()}>Synchroniser</button>}
        </div>
        {linked && (
          <button className="btn danger" onClick={() => { if (confirm('Repasser en mode local ? Les données restent sur ce téléphone mais ne seront plus partagées.')) { disconnectGithub(); setGhMsg(null) } }}>
            Déconnecter GitHub
          </button>
        )}
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h2>Utilisateur</h2>
        <div className="muted">Saisies enregistrées au nom de <b style={{ color: 'var(--text)' }}>{s.profile?.name}</b>.</div>
        <button className="btn danger" onClick={() => confirm('Changer d’utilisateur ? Les données restent sur ce téléphone.') && logout()}>Changer d’utilisateur</button>
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h2>Réinitialiser</h2>
        <div className="muted">Efface tous les biberons et toutes les mesures de l’appli, sur les deux téléphones. Les réglages et le tableur Google sont conservés.</div>
        <button className="btn danger" onClick={() => setReset(1)}>Réinitialiser les données</button>
      </div>

      {reset > 0 && (
        <div className="modal" role="dialog" aria-modal="true" aria-label="Réinitialiser les données" onClick={() => setReset(0)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            {reset === 1 ? (
              <>
                <h3>Vous êtes sur le point d’effacer toutes les données</h3>
                <p>
                  <b>{sorted.length} session{sorted.length > 1 ? 's' : ''}</b> de biberon / sein et <b>{nMeasures} mesure{nMeasures > 1 ? 's' : ''}</b> de croissance seront supprimées de l’appli, sur ce téléphone et sur celui de l’autre parent.
                </p>
                <p className={st.sheetUrl ? 'muted' : 'note err'}>
                  {st.sheetUrl
                    ? 'Le tableur Google n’est pas touché : il garde tout l’historique, et les prochaines saisies s’ajouteront à la suite.'
                    : 'Aucun tableur Google n’est relié : rien ne sera conservé. Fais d’abord une sauvegarde .xlsx (carte « Tableur Google »).'}
                </p>
                <div className="row">
                  <button className="btn grow" onClick={() => setReset(0)}>Annuler</button>
                  <button className="btn danger grow" onClick={() => setReset(2)}>Continuer</button>
                </div>
              </>
            ) : (
              <>
                <h3>Êtes-vous sûr de vouloir tout supprimer ?</h3>
                <p>Cette action est définitive : les données effacées ne pourront pas être récupérées dans l’appli.</p>
                <div className="row">
                  <button className="btn grow" onClick={() => setReset(0)}>Non, annuler</button>
                  <button className="btn danger solid grow" onClick={() => { resetData(); setReset(0) }}>Oui, tout effacer</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/** Chauffe-biberon : temps par quantité. Valeurs réglées à la main = prioritaires ; le reste est calculé. */
function WarmCard({ table }: { table: WarmStep[] }) {
  const rows = [...table].sort((a, b) => a.ml - b.ml)
  const put = (next: WarmStep[]) => saveSettings({ warmTable: next.sort((a, b) => a.ml - b.ml) })
  const edit = (i: number, patch: Partial<WarmStep>) =>
    put(rows.map((r, j) => (j === i ? { ml: Math.max(10, Math.min(300, patch.ml ?? r.ml)), sec: Math.max(10, Math.min(1200, patch.sec ?? r.sec)) } : r)))
  const free = (start: number) => {
    let m = start
    while (rows.some((r) => r.ml === m) && m <= 300) m += 10
    return m
  }
  const add = () => {
    const ml = free(rows.length ? Math.min(300, rows[rows.length - 1].ml + 30) : 90)
    put([...rows, { ml, sec: warmSec(ml, rows) ?? 180 }])
  }
  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h2>Chauffe-biberon</h2>
      <div className="muted" style={{ fontSize: 13.5 }}>
        Temps de chauffe de votre appareil. Les valeurs du tableau sont appliquées telles quelles ; pour les autres quantités, l’appli calcule le temps à partir d’elles.
      </div>
      {rows.map((r, i) => (
        <div key={i} className="row warm-row">
          <button className="step sm" aria-label={`${r.ml} ml : 10 ml de moins`} onClick={() => edit(i, { ml: r.ml - 10 })}>−</button>
          <b className="num warm-ml">{r.ml} ml</b>
          <button className="step sm" aria-label={`${r.ml} ml : 10 ml de plus`} onClick={() => edit(i, { ml: r.ml + 10 })}>+</button>
          <span className="grow" />
          <button className="step sm" aria-label={`${r.ml} ml : 10 secondes de moins`} onClick={() => edit(i, { sec: r.sec - 10 })}>−</button>
          <b className="num warm-t">{fmtDur(r.sec)}</b>
          <button className="step sm" aria-label={`${r.ml} ml : 10 secondes de plus`} onClick={() => edit(i, { sec: r.sec + 10 })}>+</button>
          <button className="btn danger sm" aria-label={`Supprimer ${r.ml} ml`} onClick={() => put(rows.filter((_, j) => j !== i))}>×</button>
        </div>
      ))}
      <div className="row">
        <button className="btn grow" onClick={add}>+ Quantité</button>
        <button className="btn" onClick={() => put(DEFAULT_WARM_TABLE.map((r) => ({ ...r })))}>Valeurs constructeur</button>
      </div>
      <div className="note">Exemples calculés : {[30, 70, 90, 150, 210].map((ml) => `${ml} ml ${fmtDur(warmSec(ml, rows) ?? 0)}`).join(' · ')}</div>
    </div>
  )
}

function AiCard() {
  const [key, setKey] = useState(aiKey)
  const [model, setModel] = useState<AiModel>(aiModel)
  const [show, setShow] = useState(false)
  const [stored, setStored] = useState(aiKey)
  const saved = key.trim() === stored
  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h2>Guide : IA</h2>
      <label className="field">
        <span>Clé API Anthropic (commence par sk-ant-)</span>
        <div className="row" style={{ gap: 6 }}>
          <input
            className="input grow"
            type={show ? 'text' : 'password'}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="sk-ant-…"
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
          <button className="btn ghost" onClick={() => setShow((v) => !v)} aria-label={show ? 'Masquer la clé' : 'Afficher la clé'}>{show ? 'Masquer' : 'Afficher'}</button>
        </div>
      </label>
      <div className="row" style={{ gap: 8 }}>
        <button className="btn grow primary" disabled={saved} onClick={() => { setAiKey(key); setStored(key.trim()) }}>{saved ? (key ? 'Clé enregistrée' : 'Aucune clé') : 'Enregistrer la clé'}</button>
        {stored && <button className="btn" onClick={() => { setAiKey(''); setKey(''); setStored('') }}>Retirer</button>}
      </div>
      <div className="seg sm" role="radiogroup" aria-label="Modèle">
        {AI_MODELS.map((m) => (
          <button key={m.id} className={model === m.id ? 'on' : ''} onClick={() => { setModel(m.id); setAiModel(m.id) }}>{m.label}</button>
        ))}
      </div>
      <div className="muted">{AI_MODELS.find((m) => m.id === model)?.note}. La clé reste sur ce téléphone : elle n’est ni synchronisée, ni envoyée au tableur ou à GitHub.</div>
    </div>
  )
}

const SKINS: { id: string; label: string; icon: string; bg: string }[] = [
  { id: 'classique', label: 'Classique', icon: '', bg: 'linear-gradient(135deg,#f4f1ea,#257de0)' },
  { id: 'sexe', label: 'Selon bébé', icon: '', bg: 'linear-gradient(135deg,#ff4f9a 50%,#2f8bff 50%)' },
  { id: 'rose', label: 'Rose bonbon', icon: '', bg: '#ff4f9a' },
  { id: 'bleu', label: 'Bleu layette', icon: '', bg: '#2f8bff' },
  { id: 'lavande', label: 'Lavande', icon: '', bg: '#8b5cf6' },
  { id: 'menthe', label: 'Menthe', icon: '', bg: '#1fae6b' },
  { id: 'ourson', label: 'Ourson', icon: '', bg: '#c4773b' },
  { id: 'gunmetal', label: 'Gunmetal', icon: '', bg: 'linear-gradient(135deg,#f2f3f5,#7d848e 50%,#24272b)' },
  { id: 'arc', label: 'Arc-en-ciel', icon: '', bg: 'linear-gradient(135deg,#ff7aa8,#ffb547,#6fd38f,#58b5ff,#a585ff)' },
]

function SkinCard({ s }: { s: State }) {
  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h2>Thème</h2>
      <div className="skins" role="radiogroup" aria-label="Thème">
        {SKINS.map((k) => (
          <button key={k.id} role="radio" aria-checked={s.skin === k.id} className={s.skin === k.id ? 'on' : ''} onClick={() => setSkin(k.id)}>
            <i style={{ background: k.bg }} />
            {k.label}
          </button>
        ))}
      </div>
      <div className="muted">Propre à ce téléphone. Le bouton clair / sombre de l’accueil reste valable : chaque thème a sa version de nuit. « Selon bébé » : rose pour une fille, bleu pour un garçon.</div>
    </div>
  )
}
