/**
 * A MunicipalityProfile shaped like Itaberá's (3521705), with the figures the
 * approved mock v8 shows, for tests of the page's second half. Illustrative:
 * the codes of the neighbours are real, the N4 values are the mock's.
 */
import type { MunicipalityProfile, ProfileSector } from '@/lib/municipalityProfile'

const r = (key: string, sector: ProfileSector, n4: number | null) => ({ key, sector, n4 })

export const ITABERA: MunicipalityProfile = {
  ibge: '3521705',
  name: 'Itaberá',
  immediateRegion: 'Itapeva',
  intermediateRegion: 'Sorocaba',
  population: 17983,
  populationYear: 2022,
  areaKm2: 1100.25,
  areaYear: 2024,
  methodVersion: 'v5.1',
  n4: 10.6e6,
  n3: 13.1e6,
  sectors: { agricultural: 10.2e6, livestock: 171e3, urban: 234e3 },
  residues: [
    r('sugarcane', 'agricultural', 0),
    r('soybean', 'agricultural', 5.61e6),
    r('corn', 'agricultural', 4.64e6),
    r('coffee', 'agricultural', 0),
    r('citrus', 'agricultural', 0),
    r('cattle', 'livestock', 99.7e3),
    r('swine', 'livestock', 47.8e3),
    r('poultry', 'livestock', 23.5e3),
    r('rsu', 'urban', 224e3),
    r('rpo', 'urban', 9.96e3),
    r('sewage', 'urban', 0),
  ],
  envelope: { n3: { min: 4.02e6, max: 28.8e6 }, n4: { min: 0, max: 27.1e6 } },
  upstream: null,
  rank: { position: 164, of: 645 },
  neighbours: [
    { ibge: '3522406', name: 'Itapeva', n4: 26.7e6 },
    { ibge: '3521002', name: 'Itaí', n4: 19.8e6 },
    { ibge: '3523206', name: 'Itararé', n4: 8.4e6 },
    { ibge: '3512902', name: 'Coronel Macedo', n4: 3.8e6 },
    { ibge: '3522703', name: 'Itaporanga', n4: 3.6e6 },
    { ibge: '3543907', name: 'Riversul', n4: 2.6e6 },
    { ibge: '4128500', name: 'Wenceslau Braz', n4: null },
  ],
  centroid: { lat: -23.86, lng: -49.14 },
}

/** Itaberá with the given fields replaced. */
export function profileLike(over: Partial<MunicipalityProfile> = {}): MunicipalityProfile {
  return { ...ITABERA, ...over }
}
