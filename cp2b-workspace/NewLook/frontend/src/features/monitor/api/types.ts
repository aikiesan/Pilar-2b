/**
 * Response types of the Biomass Monitor API, copied from
 * docs/monitor/api-contract.md v0.4 (session A). No field here that the
 * contract does not name; a missing field is a contract request, not a guess.
 */

export type Level = 'brazil' | 'uf' | 'rgint' | 'municipality'
export type MapLevel = Exclude<Level, 'brazil'>
export type Metric = 'area' | 'production' | 'residue'
export type Source = 'mapbiomas' | 'pam'
export type MapSource = Source | 'ratio'
export type Unit = 'ha' | 't' | '1'
export type Rule =
  | 'mapbiomas_zonal_sum'
  | 'pam_declared'
  | 'obs_area_x_dec_yield'
  | 'sum_of_amc'
  | 'area_fraction'
  | 'pixel_sum'
  | 'obs_over_dec'
export type LabelKey = 'observed' | 'declared' | 'obs_area_x_yield'
export type Unavailable = 'no_class' | 'no_residue_ratio' | 'not_in_release'
export type NoteKey =
  | 'no_class'
  | 'no_residue_ratio'
  | 'not_in_release'
  | 'modelled_obs_area_x_yield'
  | 'ends_2024_second_crop_raster'
/** SIDRA's flag on a timeseries point, as the API passes it on; `null` when SIDRA sent none. */
export type SidraFlag = 'ok' | 'zero' | 'not_available' | 'not_applicable' | 'suppressed'
export type SourceKey = 'mapbiomas_area' | 'pam_planted' | 'pam_harvested' | 'pam_production' | 'residue'
export type Severity = 'error' | 'warn'
export type ErrorCode = 'bad_param' | 'unknown_area' | 'unknown_crop' | 'unknown_release' | 'not_in_release'

export interface Envelope {
  release_id: number
  release_label: string
}

export interface Release {
  release_id: number
  version: string
  label: string
  git_commit: string
  year_start: number
  year_end: number
  loaded_at: string
  is_current: boolean
  /** `null` for a release whose rows are not readable yet. */
  preliminary_years: number[] | null
  files: { kind: 'csv' | 'gpkg' | 'stac'; url: string }[]
  fidelity: { compared: number; mismatches: number; max_rel_diff: number } | null
}
export interface ReleasesResponse extends Envelope {
  releases: Release[]
}

export interface Crop {
  code: string
  has_observed: boolean
  has_residue: boolean
  years: { mapbiomas: [number, number] | null; pam: [number, number] | null; residue: [number, number] | null }
}
export interface CropsResponse extends Envelope {
  crops: Crop[]
}

export interface Point {
  year: number
  value: number | null
  min: number | null
  max: number | null
  preliminary: boolean
  flag: SidraFlag | null
}
export interface Series {
  source: Source
  rule: Rule
  label_key: LabelKey
  points: Point[]
  unavailable?: Unavailable
}
export interface RatioPoint {
  year: number
  value: number | null
  preliminary: boolean
}
export interface TimeseriesResponse extends Envelope {
  crop: string
  level: Level
  code: string
  metric: Metric
  unit: Unit
  spatial_unit: Level
  series: Series[]
  harvested?: { source: 'pam'; rule: Rule; points: Point[] }
  ratio?: { unit: '1'; rule: 'obs_over_dec'; points: RatioPoint[] }
}

export interface CoverageCell {
  crop: string
  source_key: SourceKey
  available: boolean
  years: [number, number] | null
  modelled: boolean
  note_key: NoteKey | null
}
export interface CoverageResponse extends Envelope {
  cells: CoverageCell[]
}

export interface ChecksResponse extends Envelope {
  release: {
    version: string
    git_commit: string
    loaded_at: string
    years: [number, number]
    inputs: { path: string; sha256: string; bytes: number }[]
  }
  stages: { stage: string; group: string; pass: number; warn: number; error: number }[]
  findings: { stage: string; name: string; severity: Severity; detail: string | null }[]
}

export interface AreaProps {
  level: MapLevel
  code: string
  name?: string | null
  uf?: string
  cd_uf?: string
  rgint?: string
}
export interface GeometryFeature {
  type: 'Feature'
  id: string
  properties: AreaProps
  geometry: { type: 'Polygon' | 'MultiPolygon'; coordinates: unknown }
}
export interface GeometryResponse extends Envelope {
  level: MapLevel
  kind: 'outline'
  crs: 'EPSG:4674'
  type: 'FeatureCollection'
  features: GeometryFeature[]
}
/** `/geometry?level=municipality&kind=point`: ST_PointOnSurface of each outline, so it always falls inside. */
export interface PointFeature {
  type: 'Feature'
  id: string
  properties: AreaProps
  geometry: { type: 'Point'; coordinates: [number, number] }
}
export interface PointGeometryResponse extends Envelope {
  level: 'municipality'
  kind: 'point'
  crs: 'EPSG:4674'
  type: 'FeatureCollection'
  features: PointFeature[]
}

export interface MapResponse extends Envelope {
  crop: string
  metric: Metric
  source: MapSource
  year: number
  level: MapLevel
  unit: Unit
  rule: Rule
  spatial_unit: MapLevel
  preliminary: boolean
  values: Record<string, number | null>
  counts: { with_value: number; total: number }
  /** Four inner edges of five classes, computed on the server; `null` with fewer than 5 positive values. */
  breaks: [number, number, number, number] | null
  classing: 'quantile' | 'fixed'
  breaks_source: 'api_interim' | 'bbp' | 'fixed'
  unavailable?: Unavailable
}

export interface ApiErrorBody {
  code: ErrorCode | string
  message: string
}
