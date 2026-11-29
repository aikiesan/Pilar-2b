/**
 * The neighbours chapter (PR 4 design, "Vizinhos"): bars only for places that
 * have a page and methane, SP↔MG neighbours kept, and the headline ranks the
 * municipality among them.
 */
import { neighbourBars, neighboursEmptyText, neighboursHeadline } from '../profileNeighbours'
import { ITABERA, profileLike } from '@/test/municipalityProfileFixture'
import { translatorFor } from '@/test/messageTranslator'

const t = translatorFor('pt-BR')
const tEn = translatorFor('en')

describe('neighbourBars', () => {
  it('leaves out neighbours without a page; keeps SP↔MG with methane', () => {
    const p = profileLike({
      neighbours: [
        { ibge: '3522406', name: 'Itapeva', n4: 26.7e6 },
        { ibge: '4128500', name: 'Wenceslau Braz', n4: null },
        { ibge: '3100104', name: 'Abadia dos Dourados', n4: 1e6 },
      ],
    })
    expect(neighbourBars(p).map((b) => [b.name, b.self])).toEqual([
      ['Itapeva', false],
      ['Itaberá', true],
      ['Abadia dos Dourados', false],
    ])
  })

  it('drops in-scope neighbours with no N4', () => {
    const p = profileLike({ neighbours: [{ ibge: '3522406', name: 'Itapeva', n4: null }] })
    expect(neighbourBars(p).map((b) => b.name)).toEqual(['Itaberá'])
  })

  it('keeps a neighbour whose served N4 is 0, like the place itself', () => {
    const p = profileLike({ neighbours: [{ ibge: '3522406', name: 'Itapeva', n4: 0 }] })
    expect(neighbourBars(p).map((b) => [b.name, b.n4])).toEqual([['Itaberá', 10.6e6], ['Itapeva', 0]])
  })

  it('has no bar for a place without N4', () => {
    expect(neighbourBars(profileLike({ n4: null })).some((b) => b.self)).toBe(false)
  })
})

describe('neighboursHeadline', () => {
  it('ranks Itaberá 3rd of the 7', () => {
    const bars = neighbourBars(ITABERA)
    expect(neighboursHeadline(ITABERA, bars, t, 'pt-BR')).toBe('Itaberá é o 3º entre os 7 da vizinhança')
    expect(neighboursHeadline(ITABERA, bars, tEn, 'en')).toBe('Itaberá ranks 3rd of the 7 in its neighbourhood')
  })

  it('uses English ordinals', () => {
    const first = profileLike({ n4: 99e6 })
    expect(neighboursHeadline(first, neighbourBars(first), tEn, 'en')).toBe('Itaberá ranks 1st of the 7 in its neighbourhood')
  })

  it('falls back to a plain headline without a position', () => {
    const p = profileLike({ n4: null })
    expect(neighboursHeadline(p, neighbourBars(p), t, 'pt-BR')).toBe(t('neighbours.headline_plain', { name: 'Itaberá' }))
    const alone = profileLike({ neighbours: [] })
    expect(neighboursHeadline(alone, neighbourBars(alone), t, 'pt-BR')).toBe(
      t('neighbours.headline_plain', { name: 'Itaberá' }),
    )
  })
})

describe('neighboursEmptyText', () => {
  it('says the neighbours could not be loaded when they were not served', () => {
    expect(neighboursEmptyText(profileLike({ neighbours: null }), t)).toBe('Os vizinhos de Itaberá não puderam ser carregados agora.')
  })
  it('says none has potential when they were served', () => {
    expect(neighboursEmptyText(profileLike({ neighbours: [] }), t)).toBe('Nenhum vizinho de Itaberá tem potencial calculado no PILAR-2b.')
  })
})
