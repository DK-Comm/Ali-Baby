import { useState } from 'react'
import { login } from '../store'

export function Login() {
  const [name, setName] = useState('')
  const [repo, setRepo] = useState('DK-Comm/ali-baby-data')
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const go = async (withSync: boolean) => {
    setErr('')
    if (!name.trim()) return setErr('Indique ton prénom : il sert à savoir qui a saisi chaque biberon.')
    const [owner, r] = repo.trim().replace(/^https:\/\/github\.com\//, '').split('/')
    if (withSync && (!owner || !r || !token.trim())) return setErr('Dépôt (propriétaire/nom) et jeton requis pour le partage.')
    setBusy(true)
    try {
      await login({ name: name.trim(), owner: withSync ? owner : '', repo: withSync ? r : '', token: withSync ? token.trim() : '' })
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login">
      <h1 style={{ fontSize: 30, letterSpacing: '-0.02em' }}>🍼 Ali-Baby</h1>
      <p className="muted">Suivi des biberons, partagé entre les deux parents.</p>
      <label className="field">
        <span>Ton prénom</span>
        <input className="input" autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span>Dépôt GitHub privé des données</span>
        <input className="input" autoCapitalize="off" autoCorrect="off" value={repo} onChange={(e) => setRepo(e.target.value)} />
      </label>
      <label className="field">
        <span>Jeton d’accès GitHub</span>
        <input className="input" type="password" autoComplete="off" placeholder="github_pat_…" value={token} onChange={(e) => setToken(e.target.value)} />
      </label>
      <div className="note">Le jeton reste sur ce téléphone. Crée-le sur GitHub → Settings → Developer settings → Fine-grained tokens, limité à ce seul dépôt, avec la permission « Contents : Read and write ».</div>
      {err && <div className="note err">{err}</div>}
      <button className="cta" style={{ padding: 16 }} disabled={busy} onClick={() => go(true)}>{busy ? 'Connexion…' : 'Se connecter'}</button>
      <button className="btn ghost" disabled={busy} onClick={() => go(false)}>Essayer sans partage (données sur ce téléphone)</button>
    </div>
  )
}
