import { describe, expect, it } from 'vitest'
import { parseVoice, wordsToDigits } from './parse'

const kinds = (s: string) => parseVoice(s).map((a) => JSON.stringify(a))

describe('commandes vocales', () => {
  it('nombres en lettres', () => {
    expect(wordsToDigits('biberon quatre-vingt-dix')).toBe('biberon 90')
    expect(wordsToDigits('cent vingt')).toBe('120')
    expect(wordsToDigits('soixante-dix')).toBe('70')
  })
  it('biberon, bu, reste', () => {
    expect(parseVoice('biberon 90')).toEqual([{ kind: 'bottle', ml: 90 }])
    expect(parseVoice('Biberon de 90 ml')).toEqual([{ kind: 'bottle', ml: 90 }])
    expect(parseVoice('il a bu 70')).toEqual([{ kind: 'drunk', ml: 70 }])
    expect(parseVoice('reste 20')).toEqual([{ kind: 'rest', ml: 20 }])
    expect(parseVoice('il a tout bu')).toEqual([{ kind: 'rest', ml: 0 }])
    expect(parseVoice('complément 30')).toEqual([{ kind: 'complement', ml: 30 }])
  })
  it('plusieurs actions dans une phrase', () => {
    expect(kinds('biberon 90, urine et selle')).toEqual([
      '{"kind":"bottle","ml":90}', '{"kind":"flag","flag":"stool"}', '{"kind":"flag","flag":"urine"}',
    ])
  })
  it('sein', () => {
    expect(parseVoice('début sein gauche')).toEqual([{ kind: 'breastStart', side: 'L' }])
    expect(parseVoice('sein droit')).toEqual([{ kind: 'breastStart', side: 'R' }])
    expect(parseVoice('fin sein')).toEqual([{ kind: 'breastStop' }])
    expect(parseVoice('fin de la tétée')).toEqual([{ kind: 'breastStop' }])
  })
  it('couche', () => {
    expect(parseVoice('couche caca')).toEqual([{ kind: 'diaper', pee: false, poo: true }])
    expect(parseVoice('couche les deux')).toEqual([{ kind: 'diaper', pee: true, poo: true }])
    expect(parseVoice('couche mouillée')).toEqual([{ kind: 'diaper', pee: true, poo: false }])
  })
  it('température, vitamine, note', () => {
    expect(parseVoice('température 37,2')).toEqual([{ kind: 'temp', c: 37.2 }])
    expect(parseVoice('température trente-sept virgule cinq')).toEqual([{ kind: 'temp', c: 37.5 }])
    expect(parseVoice('vitamine D')).toEqual([{ kind: 'flag', flag: 'vitD' }])
    expect(parseVoice('note : a beaucoup régurgité')).toEqual([{ kind: 'note', text: 'A beaucoup régurgité' }])
    expect(parseVoice('bonjour')).toEqual([])
  })
})
