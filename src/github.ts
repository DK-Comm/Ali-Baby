// Stockage partagé : fichiers JSON dans un dépôt GitHub privé, via l'API Contents.

export interface Profile {
  name: string
  token: string
  owner: string
  repo: string
}

const b64encode = (s: string): string => {
  const bytes = new TextEncoder().encode(s)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}
const b64decode = (s: string): string => {
  const bin = atob(s.replace(/\s/g, ''))
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
}

export class GhError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

const call = async (p: Profile, path: string, init: RequestInit = {}): Promise<Response> =>
  fetch(`https://api.github.com/repos/${p.owner}/${p.repo}${path}`, {
    ...init,
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${p.token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  })

const fail = async (r: Response): Promise<never> => {
  let msg = `GitHub ${r.status}`
  try {
    msg = (await r.json()).message ?? msg
  } catch {
    /* corps non JSON */
  }
  throw new GhError(r.status, msg)
}

/** Vérifie l'accès et refuse un dépôt public : les données du bébé doivent rester privées. */
export const checkRepo = async (p: Profile): Promise<void> => {
  const r = await call(p, '')
  if (r.status === 401) throw new GhError(401, 'Jeton GitHub invalide ou expiré.')
  if (r.status === 404) throw new GhError(404, 'Dépôt introuvable, ou jeton sans accès à ce dépôt.')
  if (!r.ok) await fail(r)
  const j = await r.json()
  if (!j.private) throw new GhError(403, 'Ce dépôt est public. Utilise un dépôt privé pour les données.')
  if (j.permissions && !j.permissions.push)
    throw new GhError(403, 'Le jeton n’a pas le droit d’écriture (Contents : Read and write).')
}

/** Liste data/ → { nomDeFichier: sha }. Dépôt vide ou dossier absent → {}. */
export const listData = async (p: Profile): Promise<Record<string, string>> => {
  const r = await call(p, '/contents/data')
  if (r.status === 404) return {}
  if (!r.ok) await fail(r)
  const out: Record<string, string> = {}
  for (const f of (await r.json()) as { name: string; sha: string; type: string }[])
    if (f.type === 'file') out[f.name] = f.sha
  return out
}

export const getJson = async <T>(p: Profile, name: string): Promise<{ data: T; sha: string } | null> => {
  const r = await call(p, `/contents/data/${name}`)
  if (r.status === 404) return null
  if (!r.ok) await fail(r)
  const j = await r.json()
  return { data: JSON.parse(b64decode(j.content)) as T, sha: j.sha }
}

/** Écrit un fichier. `sha` requis pour une mise à jour ; 409/422 = quelqu'un a écrit entre-temps. */
export const putJson = async (
  p: Profile,
  name: string,
  data: unknown,
  sha: string | undefined,
): Promise<string> => {
  const r = await call(p, `/contents/data/${name}`, {
    method: 'PUT',
    body: JSON.stringify({
      message: `${name} — ${p.name}`,
      content: b64encode(JSON.stringify(data, null, 1)),
      ...(sha ? { sha } : {}),
    }),
  })
  if (!r.ok) await fail(r)
  return (await r.json()).content.sha
}
