/**
 * Response types of the Biomass Monitor API, copied from
 * docs/monitor/api-contract.md v0.6. No field here that the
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
  | 'production_x_residue_ratio'
  | 'sum_of_amc'
  | 'area_fraction'
  | 'pixel_sum'
  | 'obs_over_dec'
export type LabelKey = 'observed' | 'declared' | 'obs_area_x_yield'
/** How bbp got a value of an upper level: `sum_of_municipal` at uf, rgint and Brazil (contract v0.5). */
export type Aggregation = 'none' | 'sum_of_municipal'
/** The weight basis of a residue value; one per crop, so residue is never summed across crops. */
export type ResidueBasis = 'dry_matter' | 'wet' | 'as_received'
export type Unavailable = 'no_class' | 'no_residue_ratio' | 'not_in_release'
export type NoteKey =
  | 'no_class'
  | 'no_residue_ratio'
  | 'not_in_release'
  | 'modelled_obs_area_x_yield'
  | 'ends_2024_second_crop_raster'
/** bbp's flag on a timeseries point, as the API passes it on: a SIDRA symbol, or `no_record` where IBGE has no row at all; `null` when bbp has none. */
export type SidraFlag = 'ok' | 'zero' | 'not_available' | 'not_applicable' | 'suppressed' | 'no_record'
export type SourceKey = 'mapbiomas_area' | 'pam_planted' | 'pam_harvested' | 'pam_production' | 'residue'
export type Severity = 'error' | 'warn'
export type ErrorCode = 'bad_param' | 'unknown_area' | 'unknown_crop' | 'unknown_release' | 'not_in_release'

export interface Envelope {
  release_id: number
  release_label: string
  release_version: string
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

/** bbp's SIDRA flag on a PAM point, passed through by the API (contract v0.4, PR #72). */
/** The same codes, under the name the chart uses. */
export type PointFlag = SidraFlag
export interface Point {
  year: number
  value: number | null
  min: number | null
  max: number | null
  preliminary: boolean
  /** `null` where bbp has no flag for the row. */
  flag: SidraFlag | null
}
export interface Series {
  source: Source
  rule: Rule
  label_key: LabelKey
  /** Absent in a release without bbp's biomass_by_unit (the `sum_of_amc` fallback). */
  aggregation?: Aggregation
  /** On residue only. */
  residue_basis?: ResidueBasis | null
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

/** `/place-crops`: every crop of the release in one state or region. */
export interface PlaceCropsResponse extends Envelope {
  /** The year of the areas: the last final one. */
  year: number
  /** `years`: the first and the last with a value from either source, preliminary ones included; `null` when it has none. */
  crops: {
    code: string
    years: [number, number] | null
    /** The same, for each source apart. Missing in the answer of an API older than 2026-12-23. */
    sources?: { pam: [number, number] | null; mapbiomas: [number, number] | null }
    area_ha: number | null
  }[]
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
  /** A zero from the source stays 0; `null` is a missing value. */
  values: Record<string, number | null>
  /** `with_value` counts the positive values, or every value of a ratio map (PR #72). */
  counts: { with_value: number; total: number }
  /** Four inner edges of five classes, computed on the server; `null` with fewer than 5 positive values. */
  breaks: [number, number, number, number] | null
  classing: 'quantile' | 'fixed'
  /** `api_state`, `api_region`: cut over the one place asked for with `uf` or `region`. */
  breaks_source: 'api_interim' | 'api_state' | 'api_region' | 'bbp' | 'fixed'
  /** The state or the region asked for, when one was. */
  uf?: string
  region?: string
  /** Absent for the ratio and in a release without bbp's biomass_by_unit. */
  aggregation?: Aggregation
  /** On residue only (PAM residue; MapBiomas residue is not served). */
  residue_basis?: ResidueBasis | null
  unavailable?: Unavailable
}

export interface ApiErrorBody {
  code: ErrorCode | string
  message: string
}

/**
 * `/feedstock-map` (PR #84): one PPM or SNIS variable for every municipality, in the shape of `/map` but
 * outside bbp, so with no release. Values are IBGE's and SNIS's as published, in their own unit: a source
 * zero is 0, a municipality without a row (no answer, "..", "...", "X") is `null`.
 */
export type FeedstockUnit = 'head' | 'kg' | 'mil_m3' | 't' | 'ha'
export interface FeedstockMapResponse {
  variable: string
  /** `mapbiomas` is never served here: planted forest is put in this shape by lib/plantedForest. */
  source: 'ibge_ppm' | 'snis' | 'mapbiomas'
  source_label: string
  year: number
  /** Every year the table holds for this variable, ascending. */
  years: number[]
  level: 'municipality'
  unit: FeedstockUnit
  rule: string
  spatial_unit: 'municipality'
  preliminary: boolean
  values: Record<string, number | null>
  counts: { with_value: number; total: number }
  /** Four inner edges of five quantile classes over the national positive values; `null` with fewer than 5. */
  breaks: [number, number, number, number] | null
  classing: 'quantile'
  breaks_source: 'api_interim' | 'api_state' | 'api_region' | 'client'
  uf?: string
  region?: string
}

/** `/feedstock-timeseries`: a municipality's own values, or the sum of the scope's municipalities that have one. */
export interface FeedstockSeriesResponse {
  variable: string
  source: 'ibge_ppm' | 'snis'
  source_label: string
  level: 'brazil' | 'region' | 'uf' | 'municipality'
  code: string
  unit: FeedstockUnit
  rule: string
  aggregation: Aggregation
  /** Every year the table holds for the variable; `value` is `null` when nobody in the scope has a row. */
  /** `reported` counts the municipalities with a number, zero included; `with_value` only the positive ones. */
  points: { year: number; value: number | null; with_value: number; reported: number; preliminary: boolean }[]
}
