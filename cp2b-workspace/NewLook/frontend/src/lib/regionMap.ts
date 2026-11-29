/**
 * The immediate region's map (PR 5b design, section 5.1): geometry only, from
 * /municipalities/regions/{code}/map. The figures come from the directory.
 * The map is a bonus: null on any failure, and the page renders without it.
 */
import { mapLabelFrom, mapShapeFrom, type MapLabel, type MapShape } from './profileData'
import { serverGetJson } from './serverApi'

export interface RegionMapData {
  region: { code: string; name: string; uf: string }
  map: {
    viewbox: string
    members: MapShape[]
    others: MapShape[]
    states: { uf: string; d: string }[]
    labels: MapLabel[]
    scale: { km: number; px: number }
  }
}

type Body = Record<string, unknown>
const obj = (v: unknown): Body | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Body) : null)
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const present = <T,>(xs: (T | null)[]): T[] => xs.filter((x): x is T => x !== null)

export function regionMapFrom(body: unknown): RegionMapData | null {
  const o = obj(body)
  const region = obj(o?.region)
  const map = obj(o?.map)
  const code = str(region?.code)
  const name = str(region?.name)
  const uf = str(region?.uf)
  const viewbox = str(map?.viewbox)
  const scale = obj(map?.scale)
  const km = num(scale?.km)
  const px = num(scale?.px)
  if (!code || !name || !uf || !map || !viewbox || !Array.isArray(map.members) || km === null || px === null) {
    return null
  }
  const list = (v: unknown) => (Array.isArray(v) ? v : [])
  return {
    region: { code, name, uf },
    map: {
      viewbox,
      members: present(list(map.members).map((v) => mapShapeFrom(v))),
      others: present(list(map.others).map((v) => mapShapeFrom(v))),
      states: present(
        list(map.states).map((v) => {
          const s = obj(v)
          const sUf = str(s?.uf)
          const d = str(s?.d)
          return sUf && d ? { uf: sUf, d } : null
        }),
      ),
      labels: present(list(map.labels).map(mapLabelFrom)),
      scale: { km, px },
    },
  }
}

export async function loadRegionMap(code: string): Promise<RegionMapData | null> {
  return regionMapFrom(await serverGetJson(`/municipalities/regions/${code}/map`, { timeoutMs: 10000 }))
}
