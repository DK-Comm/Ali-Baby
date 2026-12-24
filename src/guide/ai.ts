// Réponse rédigée par Claude à partir des passages du livre trouvés par la recherche locale.
// La clé reste sur ce téléphone (jamais synchronisée ni envoyée ailleurs qu'à l'API Anthropic).
import Anthropic from '@anthropic-ai/sdk'
import { Book, Result } from './engine'

export const AI_MODELS = [
  { id: 'claude-opus-5-6', label: 'Opus 5.6', note: 'le plus fiable · ≈ 4 ¢ US la question' },
  { id: 'claude-sonnet-5-6', label: 'Sonnet 5.6', note: 'intermédiaire · ≈ 2 ¢ US' },
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5', note: 'le moins cher · ≈ 0,1 ¢ US' },
] as const
export type AiModel = (typeof AI_MODELS)[number]['id']

const K_KEY = 'alibaby.aiKey'
const K_MODEL = 'alibaby.aiModel'
export const aiKey = () => localStorage.getItem(K_KEY) ?? ''
export const setAiKey = (k: string) => (k ? localStorage.setItem(K_KEY, k.trim()) : localStorage.removeItem(K_KEY))
export const aiModel = (): AiModel => (AI_MODELS.find((m) => m.id === localStorage.getItem(K_MODEL))?.id ?? 'claude-opus-5-6')
export const setAiModel = (m: AiModel) => localStorage.setItem(K_MODEL, m)

const SYSTEM = `Tu aides des parents d'un nourrisson au Québec. Tu réponds en français, simplement, à partir des extraits du guide « Mieux vivre avec notre enfant » fournis dans le message.
- Appuie-toi d'abord sur les extraits et cite les pages entre parenthèses, par exemple (p. 412).
- Si les extraits ne répondent pas à la question, dis-le en une phrase, puis donne seulement des repères généraux prudents.
- Réponse courte : 3 à 8 phrases ou une courte liste.
- Si la question évoque un signe d'urgence (difficulté à respirer, fièvre chez un bébé de moins de 3 mois, bébé mou ou difficile à réveiller, déshydratation), commence par conseiller d'appeler Info-Santé 811 ou le 911.
- Tu ne poses pas de diagnostic.`

/** Pages complètes des meilleurs passages, bornées pour garder la question bon marché. */
export const excerpts = (book: Book, res: Result, maxPages = 6, maxChars = 3200) => {
  const seen = new Set<number>()
  const out: string[] = []
  for (const h of res.hits) {
    if (seen.has(h.at) || out.length >= maxPages) continue
    seen.add(h.at)
    const p = book.pages[h.at]
    const text = p.text.replace(/\s+/g, ' ').trim().slice(0, maxChars)
    out.push(`[page ${p.n ?? '?'}${p.chapter ? ` · ${p.chapter}` : ''}]\n${text}`)
  }
  return out
}

export class AiError extends Error {}

export async function askAi(opts: {
  question: string
  passages: string[]
  ageDays: number | null
  onText: (soFar: string) => void
  signal?: AbortSignal
}): Promise<string> {
  const key = aiKey()
  if (!key) throw new AiError('Ajoute une clé API dans Réglages → Guide : IA.')
  const model = aiModel()
  const client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 1 })
  const age = opts.ageDays != null ? `Âge du bébé : ${opts.ageDays} jours.\n\n` : ''
  const body = `${age}Extraits du guide :\n\n${opts.passages.join('\n\n---\n\n') || '(aucun extrait trouvé)'}\n\nQuestion : ${opts.question}`
  // Les modèles Opus et Sonnet repassent sur un autre modèle si leur filtre de sécurité refuse ; Haiku n'a pas cette option.
  const fallback = model === 'claude-haiku-5-5' ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
  let text = ''
  try {
    const stream = client.beta.messages.stream(
      {
        model,
        max_tokens: 4000,
        output_config: { effort: 'medium' },
        system: SYSTEM,
        messages: [{ role: 'user', content: body }],
        ...fallback,
      },
      { signal: opts.signal },
    )
    stream.on('text', (d) => {
      text += d
      opts.onText(text)
    })
    const msg = await stream.finalMessage()
    if (msg.stop_reason === 'refusal') throw new AiError('L’IA a refusé de répondre à cette question.')
    return text
  } catch (e) {
    if (e instanceof AiError) throw e
    if (e instanceof Anthropic.AuthenticationError) throw new AiError('Clé API refusée : vérifie-la dans Réglages.')
    if (e instanceof Anthropic.PermissionDeniedError) throw new AiError('Cette clé n’a pas accès à ce modèle.')
    if (e instanceof Anthropic.RateLimitError) throw new AiError('Trop de questions d’un coup : réessaie dans une minute.')
    if (e instanceof Anthropic.APIUserAbortError) throw new AiError('Annulé.')
    if (e instanceof Anthropic.APIConnectionError) throw new AiError('Pas de connexion internet.')
    if (e instanceof Anthropic.APIError) throw new AiError(`Erreur de l’API (${e.status ?? '?'}).`)
    throw e
  }
}
