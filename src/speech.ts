import { Capacitor } from '@capacitor/core'
import { SpeechRecognition } from '@capacitor-community/speech-recognition'

/** Dictée vocale en français : renvoie le texte reconnu ('' si rien). */
export const dictate = async (prompt?: string, popup = true): Promise<string> => {
  if (Capacitor.isNativePlatform()) {
    const { available } = await SpeechRecognition.available()
    if (!available) throw new Error('Reconnaissance vocale indisponible sur ce téléphone.')
    // Demander l'autorisation seulement si elle manque (la redemander à chaque fois peut couper le micro).
    let perm = await SpeechRecognition.checkPermissions().catch(() => null)
    if (perm?.speechRecognition !== 'granted') perm = await SpeechRecognition.requestPermissions()
    if (perm.speechRecognition !== 'granted') throw new Error('Micro non autorisé : autorise-le dans les réglages Android de l’appli.')
    const opts = { language: 'fr-FR', maxResults: 1, prompt: prompt ?? 'Dicte ton observation', partialResults: false, popup }
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
    // Une dictée précédente peut tenir encore le micro (« occupé ») : on la libère avant de démarrer.
    await SpeechRecognition.stop().catch(() => {})
    await wait(250)
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await SpeechRecognition.start(opts)
        return res?.matches?.[0] ?? ''
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        // Rien entendu ou rien compris : pas une panne de micro.
        if (/no match|no speech|didn't understand/i.test(msg)) return ''
        // Micro encore occupé ou recogniseur pas prêt : on libère et on réessaie, deux fois au plus.
        if (attempt < 2 && /busy|client side|audio recording|^\d+$/i.test(msg)) {
          await SpeechRecognition.stop().catch(() => {})
          await wait(500 + attempt * 400)
          continue
        }
        if (/permission/i.test(msg)) throw new Error('Micro non autorisé : autorise-le dans les réglages Android de l’appli.')
        if (/network|server/i.test(msg)) throw new Error('Reconnaissance vocale sans réseau : installe le pack français hors connexion (Google › Voix).')
        throw new Error(msg)
      }
    }
  }
  const Ctor = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition
  if (!Ctor) throw new Error('Dictée non disponible dans ce navigateur.')
  return new Promise((resolve, reject) => {
    const rec = new Ctor()
    rec.lang = 'fr-FR'
    rec.interimResults = false
    let text = ''
    rec.onresult = (e: any) => (text = e.results[0][0].transcript)
    rec.onerror = (e: any) => reject(new Error(`Dictée : ${e.error}`))
    rec.onend = () => resolve(text)
    rec.start()
  })
}
