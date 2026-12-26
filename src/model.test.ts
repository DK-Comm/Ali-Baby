import { describe, expect, it } from 'vitest'
import { hhmm, fmtAgeExact } from './model'
import {
  DEFAULT_SETTINGS, Feed, breastSecs, isActive, isOpen, mergeFeeds, stopBreast, tapBreast, nextFeedAt, withBottles, predictNext, recommendedMl, rowsForDay, wasteMl,
} from './model'

const feed = (ts: string, ml: number, extra: Partial<Feed> = {}): Feed => ({
  id: ts, ts: new Date(ts).toISOString(), author: 'A', breastMin: 0, bottleMl: ml, preparedMl: null,
  stool: false, urine: false, vitD: false, navel: false, tempC: null, notes: '',
  updatedAt: '2026-01-01T00:00:00.000Z', ...extra,
})

describe('lignes du jour', () => {
  const feeds = [feed('2026-12-10T22:00', 90), feed('2026-12-11T01:10', 80), feed('2026-12-11T03:40', 100)]
  const rows = rowsForDay(feeds, '2026-12-11', 180)
  it('numérote et cumule par journée', () => {
    expect(rows.map((r) => r.no)).toEqual([1, 2])
    expect(rows.map((r) => r.cumulMl)).toEqual([80, 180])
  })
  it('calcule le laps réel, y compris par rapport à la veille', () => {
    expect(rows.map((r) => r.lapsMin)).toEqual([190, 150])
  })
  it('prochain biberon = heure + intervalle paramétrable', () => {
    expect(nextFeedAt(feeds, 180)!.getTime()).toBe(new Date('2026-12-11T06:40').getTime())
    expect(nextFeedAt(feeds, 150)!.getTime()).toBe(new Date('2026-12-11T06:10').getTime())
  })
})

describe('dose recommandée', () => {
  it('suit l’âge', () => {
    const s = { ...DEFAULT_SETTINGS, birthDate: '2026-12-01' }
    expect(recommendedMl(s, new Date('2026-12-03T10:00'))).toBe(180)
    expect(recommendedMl(s, new Date('2026-12-20T10:00'))).toBe(540)
    expect(recommendedMl(s, new Date('2027-01-15T10:00'))).toBe(720)
  })
  it('sans date de naissance : inconnue', () => {
    expect(recommendedMl(DEFAULT_SETTINGS, new Date())).toBeNull()
  })
  it('mode poids : règle d’Appert', () => {
    const s = { ...DEFAULT_SETTINGS, doseMode: 'poids' as const, weightG: 4000 }
    expect(recommendedMl(s, new Date())).toBe(650)
  })
})

describe('prédiction', () => {
  it('retombe sur la dose quand l’historique est insuffisant', () => {
    const s = { ...DEFAULT_SETTINGS, birthDate: '2026-11-01' }
    const p = predictNext([], s, new Date('2026-12-11T10:00'))
    expect(p.basis).toBe('dose')
    expect(p.prepareMl).toBe(90)
  })
  it('privilégie les biberons pris à la même heure', () => {
    const feeds: Feed[] = []
    for (let d = 1; d <= 6; d++) {
      feeds.push(feed(`2026-12-0${d}T03:00`, 60), feed(`2026-12-0${d}T15:00`, 150))
    }
    const night = predictNext(feeds, DEFAULT_SETTINGS, new Date('2026-12-07T03:00'))
    const day = predictNext(feeds, DEFAULT_SETTINGS, new Date('2026-12-07T15:00'))
    expect(night.basis).toBe('historique')
    expect(night.expectedMl).toBeLessThan(day.expectedMl)
    expect(day.prepareMl).toBe(150)
  })
})

describe('gaspillage et fusion', () => {
  it('ne compte que les biberons où le préparé est renseigné', () => {
    const w = wasteMl([feed('2026-12-01T03:00', 60, { preparedMl: 90 }), feed('2026-12-01T06:00', 80)])
    expect(w).toEqual({ wasted: 30, prepared: 90, tracked: 1 })
  })
  it('garde la version la plus récente', () => {
    const a = feed('2026-12-01T03:00', 60)
    const b = { ...a, bottleMl: 90, updatedAt: '2026-02-01T00:00:00.000Z' }
    expect(mergeFeeds({ [a.id]: a }, [b]).merged[a.id].bottleMl).toBe(90)
    expect(mergeFeeds({ [b.id]: b }, [a]).changed).toBe(false)
  })
})

describe('session à plusieurs biberons', () => {
  const f = withBottles(feed('2026-12-01T03:00', 0), [
    { preparedMl: 90, drunkMl: 90 },
    { preparedMl: 30, drunkMl: 20 },
  ])
  it('additionne bu et préparé', () => {
    expect([f.bottleMl, f.preparedMl]).toEqual([110, 120])
    expect(wasteMl([f]).wasted).toBe(10)
  })
  it('une session en cours ne compte ni dans le gaspillage ni dans la prévision', () => {
    const open = withBottles(feed('2026-12-01T06:00', 0), [{ preparedMl: 90, drunkMl: null }])
    expect(isOpen(open)).toBe(true)
    expect(wasteMl([open]).tracked).toBe(0)
  })
})

describe('chrono des deux seins', () => {
  const t = (hm: string) => new Date(`2026-12-01T${hm}`)
  it('gauche puis droit : chaque côté a son cumul, le total suit', () => {
    let f = tapBreast(feed('2026-12-01T03:00', 0), 'L', t('03:00:00'))
    expect(isActive(f)).toBe(true)
    expect(breastSecs(f, t('03:04:10')).L).toBe(250)
    f = tapBreast(f, 'R', t('03:07:00')) // bascule : arrête la gauche, démarre la droite
    expect([f.breastL, f.breastSide]).toEqual([420, 'R'])
    f = tapBreast(f, 'R', t('03:12:00')) // même bouton : arrêt
    expect([f.breastL, f.breastR, f.breastMin, isActive(f)]).toEqual([420, 300, 12, false])
    f = stopBreast(tapBreast(f, 'L', t('03:13:00')), t('03:14:00')) // reprise à gauche
    expect(f.breastL).toBe(480)
  })
})

import { planAlarm, planReminders } from './alarm'
describe('rappels du prochain biberon', () => {
  const feedAt = new Date('2026-12-11T17:00')
  it('15, 10, 5 min avant puis à l’heure : quatre notifications', () => {
    const plan = planReminders(feedAt, [15, 10, 5, 0], 'Ali', new Date('2026-12-11T14:00'))
    expect(plan.map((r) => hhmm(r.at))).toEqual(['16:45', '16:50', '16:55', '17:00'])
    expect(plan[0].title).toBe('Biberon de Ali dans 15 min')
    expect(plan[3].title).toBe('Biberon de Ali : c’est l’heure')
  })
  it('ne programme pas les rappels déjà passés', () => {
    expect(planReminders(feedAt, [15, 10, 5, 0], '', new Date('2026-12-11T16:52')).map((r) => hhmm(r.at))).toEqual(['16:55', '17:00'])
  })
})

describe('âge exact', () => {
  it('décompose en années, semaines, jours, heures et minutes', () => {
    expect(fmtAgeExact('2025-12-01', '08:00', new Date(2026, 11, 11, 13, 35))).toBe('1 an, 1 semaine, 3 jours, 5 h et 35 min')
  })
  it('emprunte un jour quand l’heure de naissance n’est pas encore passée', () => {
    expect(fmtAgeExact('2026-11-20', '18:30', new Date(2026, 11, 11, 9, 0))).toBe('2 semaines, 6 jours, 14 h et 30 min')
  })
  it('gère les mois et les fins de mois', () => {
    expect(fmtAgeExact('2026-08-31', '10:00', new Date(2026, 9, 2, 10, 5))).toBe('1 mois, 2 jours et 5 min')
  })
  it('sans heure de naissance : jours seulement', () => {
    expect(fmtAgeExact('2026-11-18', '', new Date(2026, 11, 11, 9, 0))).toBe('3 semaines et 2 jours')
    expect(fmtAgeExact('', '', new Date())).toBe('')
  })
})

describe('alarme sonore', () => {
  const feedAt = new Date('2026-12-11T17:00')
  it('sonne à l’heure du biberon moins le temps de préparation', () => {
    expect(hhmm(planAlarm(feedAt, 10, new Date('2026-12-11T14:00'))!)).toBe('16:50')
    expect(hhmm(planAlarm(feedAt, 0, new Date('2026-12-11T14:00'))!)).toBe('17:00')
  })
  it('pas d’alarme si l’heure est passée ou sans biberon', () => {
    expect(planAlarm(feedAt, 10, new Date('2026-12-11T16:55'))).toBeNull()
    expect(planAlarm(null, 10, new Date())).toBeNull()
  })
})

import { DEFAULT_WARM_TABLE, warmSec } from './model'
describe('warmSec', () => {
  it('rend exactement les valeurs du tableau', () => {
    for (const p of DEFAULT_WARM_TABLE) expect(warmSec(p.ml, DEFAULT_WARM_TABLE)).toBe(p.sec)
  })
  it('calcule les quantités intermédiaires', () => {
    const t = warmSec(70, DEFAULT_WARM_TABLE)!
    expect(t).toBeGreaterThan(170)
    expect(t).toBeLessThan(200)
    expect(warmSec(300, DEFAULT_WARM_TABLE)!).toBeGreaterThan(330)
    expect(warmSec(30, DEFAULT_WARM_TABLE)!).toBeLessThan(170)
  })
  it('une valeur réglée à la main prévaut', () => {
    const t = [...DEFAULT_WARM_TABLE, { ml: 70, sec: 200 }]
    expect(warmSec(70, t)).toBe(200)
  })
  it('rien sans quantité', () => expect(warmSec(0, DEFAULT_WARM_TABLE)).toBeNull())
})

import { dutyList, dutyNames, myNextFeedAt, slotTimes, toggleDuty } from './model'
describe('tour de garde', () => {
  const f = (ts: string, author = 'David') => ({ id: ts, ts, author, deleted: false }) as unknown as Parameters<typeof slotTimes>[0][number]
  const feeds = [f('2026-12-18T10:00:00.000Z'), f('2026-12-18T13:00:00.000Z', 'Karine')]
  it('6 biberons toutes les 3 h depuis le dernier', () => {
    const s = slotTimes(feeds, 180)
    expect(s).toHaveLength(6)
    expect(s[0].toISOString()).toBe('2026-12-18T16:00:00.000Z')
    expect(s[5].toISOString()).toBe('2026-12-19T07:00:00.000Z')
  })
  it('choix, retour aux deux, et décalage après un biberon', () => {
    let d = toggleDuty(feeds, undefined, 1, 'Karine')
    expect(dutyList(feeds, d)).toEqual(['', 'Karine', '', '', '', ''])
    expect(dutyList(feeds, toggleDuty(feeds, d, 1, 'Karine'))).toEqual(['', '', '', '', '', ''])
    d = toggleDuty(feeds, d, 0, 'Karine')
    const after = [...feeds, f('2026-12-18T15:20:00.000Z', 'Karine')]
    expect(dutyList(after, d)).toEqual(['Karine', '', '', '', '', ''])
  })
  it('alarme de ce téléphone : premier biberon libre ou à soi', () => {
    const s = slotTimes(feeds, 180)
    expect(myNextFeedAt(s, ['Karine', '', ''], 'David')).toEqual(s[1])
    expect(myNextFeedAt(s, ['Karine', 'david'], 'David')).toEqual(s[1])
    expect(myNextFeedAt(s, ['Karine', '', ''], 'Karine')).toEqual(s[0])
    expect(myNextFeedAt(s, Array(6).fill('Karine'), 'David')).toBeNull()
  })
  it('prénoms : soi et l’autre parent, sans « Papier »', () => {
    expect(dutyNames([...feeds, f('2026-12-18T14:00:00.000Z', 'Papier')], 'David', new Date('2026-12-18T16:00:00Z'))).toEqual(['David', 'Karine'])
  })
})

describe('formats', () => {
  it('durées : minutes, puis heures en exposant', async () => {
    const { fmtMin, fmtDur } = await import('./model')
    expect(fmtMin(26)).toBe("26'")
    expect(fmtMin(65)).toBe("1ʰ05'")
    expect(fmtDur(750)).toBe(`12'30"`)
    expect(fmtDur(3930)).toBe(`1ʰ05'30"`)
  })
  it('volumes : ml, puis litres à partir de 1000 ml', async () => {
    const { fmtMl } = await import('./model')
    expect(fmtMl(590)).toBe('590 ml')
    expect(fmtMl(1000)).toBe('1 L')
    expect(fmtMl(1250)).toBe('1,25 L')
    expect(fmtMl(8908)).toBe('8,91 L')
  })
})

import { mealsOf, pausesOf } from './components/Pauses'
describe('pauses', () => {
  it('fusionne biberon + sein, calcule les pauses, ignore le papier et les écarts > 8 h', () => {
    const f = (id: string, ts: string, extra: object) => ({ id, ts, author: 'Karine', bottles: [], bottleMl: 0, breastMin: 0, updatedAt: ts, ...extra }) as never
    const feeds = [
      f('p', '2026-12-20T00:00:00.000Z', { author: 'Papier', bottles: [{ preparedMl: 60, drunkMl: 60 }] }),
      f('a', '2026-12-20T10:00:00.000Z', { bottles: [{ preparedMl: 90, drunkMl: 80 }], endedAt: '2026-12-20T10:20:00.000Z' }),
      f('b', '2026-12-20T13:00:00.000Z', { breastMin: 30, breastL: 1800, breastEnd: '2026-12-20T13:30:00.000Z' }),
      f('c', '2026-12-21T03:00:00.000Z', { bottles: [{ preparedMl: 90, drunkMl: 90 }] }),
    ]
    const m = mealsOf(feeds)
    expect(m.length).toBe(3)
    const p = pausesOf(m)
    expect(p.map((x) => x.min)).toEqual([160]) // 10:20 → 13:00 ; 13:30 → 03:00 (13 h 30) ignorée
  })
})
