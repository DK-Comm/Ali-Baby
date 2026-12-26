// Applique les actions vocales à la session du moment (ou en crée une), comme le ferait le bandeau.
import { blankFeed, deleteDiaper, deleteFeed, getState, newDiaper, saveDiaper, saveFeed } from '../store'
import { bottlesOf, Feed, isActive, liveFeeds, stopBreast, tapBreast, withBottles } from '../model'
import type { VoiceAction } from './parse'

const RECENT_MS = 3600000

/** Enregistre les actions ; renvoie de quoi annuler. */
export const applyVoice = (actions: VoiceAction[], at = new Date()): (() => void) => {
  // Couche : enregistrée à part ; le reste suit (repas)
  const dps = actions.filter((a) => a.kind === 'diaper')
  const made = dps.map((a) => {
    const d = newDiaper(a.kind === 'diaper' && a.pee, a.kind === 'diaper' && a.poo, at)
    saveDiaper(d)
    return d.id
  })
  actions = actions.filter((a) => a.kind !== 'diaper')
  if (!actions.length) return () => made.forEach(deleteDiaper)

  const st = getState()
  const sorted = liveFeeds(st.feeds)
  const last = sorted[sorted.length - 1]
  const recent = last && (isActive(last) || at.getTime() - new Date(last.ts).getTime() < RECENT_MS) ? last : null
  const before = recent ? { ...recent } : null
  let f: Feed | null = recent
  let created = false
  const ensure = () => {
    if (!f) {
      f = withBottles(blankFeed(at), [])
      created = true
    }
    return f
  }
  const bottle = actions.find((a) => a.kind === 'bottle')
  if (bottle && bottle.kind === 'bottle') {
    // Un nouveau biberon ouvre une nouvelle session, sauf si la session récente n'a pas encore de biberon (tétée juste avant).
    if (f && bottlesOf(f).length === 0) f = withBottles(f, [{ preparedMl: bottle.ml, drunkMl: null }])
    else {
      f = withBottles(blankFeed(at), [{ preparedMl: bottle.ml, drunkMl: null }])
      created = true
    }
  }
  for (const a of actions) {
    const cur = ensure()
    const bs = bottlesOf(cur).map((b) => ({ ...b }))
    const openIdx = bs.map((b) => b.drunkMl == null).lastIndexOf(true)
    const target = openIdx >= 0 ? openIdx : bs.length - 1
    switch (a.kind) {
      case 'complement':
        f = withBottles(cur, [...bs, { preparedMl: a.ml, drunkMl: null, ts: at.toISOString() }])
        break
      case 'drunk':
        if (target < 0) f = withBottles(cur, [{ preparedMl: a.ml, drunkMl: a.ml }])
        else {
          bs[target].preparedMl = Math.max(bs[target].preparedMl, a.ml)
          bs[target].drunkMl = a.ml
          f = { ...withBottles(cur, bs), endedAt: at.toISOString() }
        }
        break
      case 'rest':
        if (target >= 0) {
          bs[target].drunkMl = Math.max(0, bs[target].preparedMl - a.ml)
          f = { ...withBottles(cur, bs), endedAt: at.toISOString() }
        }
        break
      case 'breastStart':
        f = cur.breastStart && cur.breastSide === a.side ? cur : tapBreast(cur, a.side, at)
        break
      case 'breastStop':
        f = stopBreast(cur, at)
        break
      case 'flag':
        f = { ...cur, [a.flag]: true }
        break
      case 'temp':
        f = { ...cur, tempC: a.c }
        break
      case 'diaper':
        break
      case 'note':
        f = { ...cur, notes: cur.notes ? `${cur.notes} · ${a.text}` : a.text }
        break
    }
  }
  if (!f) return () => {}
  const saved = f as Feed
  saveFeed(saved)
  // Si un nouveau biberon a été ouvert alors que la session récente avait encore un chrono, celui-ci reste tel quel.
  return () => {
    made.forEach(deleteDiaper)
    if (created) deleteFeed(saved.id)
    if (before && before.id === saved.id) saveFeed(before)
  }
}
