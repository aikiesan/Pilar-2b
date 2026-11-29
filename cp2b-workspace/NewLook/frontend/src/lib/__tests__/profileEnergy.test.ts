/**
 * The energy chapter's sentences and links (PR 4 design, "Energia" and
 * "Calculadora"): the hook follows the main sector, electricity uses the
 * calculator's own factors, and the calculator link names a place and an
 * activity, never a quantity, and only in SP.
 */
import { bigFigure, calculatorHref, electricityGwh, electricityText, energyHook, mainSector, methaneMix, transitionSteps } from '../profileEnergy'
import { PROFILE_SECTORS, type ProfileSector } from '../municipalityProfile'
import { ITABERA, profileLike } from '@/test/municipalityProfileFixture'
import { formatterFor, translatorFor } from '@/test/messageTranslator'

const t = translatorFor('pt-BR')
const f = formatterFor('pt-BR')
const tEn = translatorFor('en')
const fEn = formatterFor('en')
const r = (key: string, n4: number | null, sector: ProfileSector = 'agricultural') => ({ key, sector, n4 })

describe('electricityGwh', () => {
  it('uses the calculator factors (35.8 MJ/Nm³, 35 %)', () => {
    expect(electricityGwh(10.6e6)).toBeCloseTo(36.9, 1)
  })
})

describe('mainSector', () => {
  it('picks the largest sector', () => {
    expect(mainSector({ sectors: { agricultural: 10.2e6, livestock: 1.7e5, urban: 2.3e5 } })).toBe('agricultural')
    expect(mainSector({ sectors: { agricultural: 1e5, livestock: 2e5, urban: 9e6 } })).toBe('urban')
  })
  it('is null when no sector has methane', () => {
    expect(mainSector({ sectors: { agricultural: null, livestock: 0, urban: null } })).toBeNull()
  })
})

describe('calculatorHref', () => {
  it('carries the top residue that has a calculator activity', () => {
    expect(calculatorHref({ ibge: '3521705', residues: [r('soybean', 5.6e6), r('corn', 4.6e6)] })).toBe(
      '/calculator?m=3521705&a=soy',
    )
  })
  it('skips urban residues to the first one with an activity', () => {
    expect(calculatorHref({ ibge: '3509502', residues: [r('rsu', 9e6, 'urban'), r('sugarcane', 1e6)] })).toBe(
      '/calculator?m=3509502&a=sugarcane',
    )
  })
  it('carries only the place when no residue with methane has an activity', () => {
    expect(
      calculatorHref({ ibge: '3550308', residues: [r('rsu', 9e7, 'urban'), r('sewage', 1e7, 'urban'), r('corn', 0)] }),
    ).toBe('/calculator?m=3550308')
  })
  it('is null outside SP', () => {
    expect(calculatorHref({ ibge: '3106200', residues: [r('corn', 1e6)] })).toBeNull()
  })
})

describe('energyHook', () => {
  it('names the two main agricultural residues', () => {
    const hook = energyHook(ITABERA, t, f)!
    expect(hook.heading).toBe('O que sobra da soja e do milho pode virar gás')
    expect(hook.eyebrow).toBe('E o que sobra da colheita?')
    expect(hook.body).toContain('a conta inclui soja e milho.')
  })
  it('leaves out of the paragraph residues under 1 % of the methane', () => {
    const tiny = profileLike({ residues: [...ITABERA.residues.filter((x) => x.key !== 'coffee'), r('coffee', 520)] })
    expect(energyHook(tiny, t, f)!.body).not.toContain('café')
  })
  it('never names a residue under 1 % in the heading', () => {
    const p = profileLike({ residues: [r('soybean', 10e6), r('coffee', 520), r('rsu', 2e5, 'urban')] })
    expect(energyHook(p, t, f)!.heading).toBe('O que sobra da soja pode virar gás')
  })
  it('has its English template', () => {
    expect(energyHook(ITABERA, tEn, fEn)!.heading).toBe('What is left of the soybean and corn can become gas')
  })
  it('uses the urban wording when the city leads', () => {
    const urban = profileLike({
      sectors: { agricultural: 1e5, livestock: 1e5, urban: 9e6 },
      residues: [r('rsu', 8e6, 'urban'), r('sewage', 1e6, 'urban')],
    })
    const hook = energyHook(urban, t, f)!
    expect(hook.heading).toBe(t('energy.hook.urban.heading'))
    expect(hook.body).toContain('lixo orgânico urbano')
  })
  it('is null without N4', () => {
    expect(energyHook(profileLike({ n4: null }), t, f)).toBeNull()
  })
})

// A served 0 is a modelled result (26 SP municipalities, e.g. Silveiras), not "em cálculo".
const ZERO = profileLike({
  name: 'Silveiras',
  n4: 0,
  sectors: { agricultural: 0, livestock: 0, urban: 0 },
  residues: ITABERA.residues.map((x) => ({ ...x, n4: 0 })),
})

describe('energyHook with a served N4 of 0', () => {
  it('says no residue reaches accessible methane', () => {
    const hook = energyHook(ZERO, t, f)!
    expect(hook.heading).toBe('Hoje, nenhum resíduo de Silveiras chega ao metano acessível')
    expect(hook.body).toContain('(N4)')
    expect(energyHook(ZERO, tEn, fEn)!.heading).toBe('Today none of the residues of Silveiras reaches accessible methane')
  })
})

describe('electricityText', () => {
  it('rounds to two significant digits', () => {
    expect(electricityText(10.6e6, t, f)).toBe('≈ 37 GWh/ano')
  })
  it('writes a tiny amount as under 0.1, never a long decimal', () => {
    expect(electricityText(0.35, t, f)).toBe('< 0,1 GWh/ano')
    expect(electricityText(0.35, tEn, fEn)).toBe('< 0.1 GWh/year')
  })
  it('is null without methane', () => {
    expect(electricityText(0, t, f)).toBeNull()
  })
})

describe('transitionSteps', () => {
  it.each(PROFILE_SECTORS)('gives three filled steps for %s in both languages', (sector) => {
    for (const tr of [t, tEn]) {
      const steps = transitionSteps(sector, tr)
      expect(steps).toHaveLength(3)
      steps.forEach((s) => {
        expect(s.title.length).toBeGreaterThan(0)
        expect(s.body.length).toBeGreaterThan(0)
      })
    }
  })
})

describe('methaneMix', () => {
  it('lists residues of at least 1 % and groups the rest', () => {
    const mix = methaneMix(profileLike({ residues: [...ITABERA.residues.filter((x) => x.key !== 'coffee'), r('coffee', 520)] }))
    expect(mix.map((m) => m.key)).toEqual(['soybean', 'corn', 'rsu', 'other'])
    const other = mix[mix.length - 1]
    expect(other.n4).toBeCloseTo(99.7e3 + 47.8e3 + 23.5e3 + 9.96e3 + 520, 0)
    expect(other.sector).toBeNull()
  })
  it('marks a share under 1 % so it never reads 0 %', () => {
    const p = profileLike({ residues: [r('soybean', 10.59e6), r('coffee', 520)] })
    expect(methaneMix(p).find((m) => m.key === 'other')!.small).toBe(true)
    expect(methaneMix(p).find((m) => m.key === 'soybean')!.small).toBe(false)
  })
  it('has no "other" when nothing is small', () => {
    const p = profileLike({ residues: [r('soybean', 6e6), r('corn', 4.6e6)] })
    expect(methaneMix(p).map((m) => m.key)).toEqual(['soybean', 'corn'])
  })
  it('is empty without N4', () => {
    expect(methaneMix(profileLike({ n4: null }))).toEqual([])
  })
})

describe('bigFigure', () => {
  it('says "de Nm³" only after millions', () => {
    expect(bigFigure(10.6e6, t, f)).toEqual({ value: '10,6 milhões', caption: 'de Nm³ de metano por ano, contando só o que chega a uma usina viável' })
    expect(bigFigure(786e3, t, f)).toEqual({ value: '786 mil', caption: 'Nm³ de metano por ano, contando só o que chega a uma usina viável' })
    expect(bigFigure(0, t, f).caption).toMatch(/^Nm³ de metano/)
  })
  it('has one English caption', () => {
    expect(bigFigure(786e3, tEn, fEn)).toEqual({ value: '786 thousand', caption: 'Nm³ of methane a year, counting only what can reach a viable plant' })
  })
})
