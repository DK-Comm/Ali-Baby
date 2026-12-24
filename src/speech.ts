import { Capacitor } from '@capacitor/core'
import { SpeechRecognition } from '@capacitor-community/speech-recognition'

/** Dictée vocale en français : renvoie le texte reconnu ('' si rien). */
export const dictate = async (prompt?: string, popup = true): Promise<string> => {
  if (Capacitor.isNativePlatform()) {
    const { available } = await SpeechRecognition.available()
    if (!available) throw new Error('Reconnaissance vocale indisponible sur ce téléphone.')
    const perm = await SpeechRecognition.requestPermissions()
    if (perm.speechRecognition !== 'granted') throw new Error('Micro non autorisé.')
    const res = await SpeechRecognition.start({
      language: 'fr-FR',
      maxResults: 1,
      prompt: prompt ?? 'Dicte ton observation',
      partialResults: false,
      popup,
    })
    return res?.matches?.[0] ?? ''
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
