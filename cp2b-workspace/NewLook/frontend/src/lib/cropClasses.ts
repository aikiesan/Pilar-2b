/**
 * How the Biomass Monitor bar paints a crop (or any feedstock) with São Paulo's
 * colours, in every scope.
 *
 * The values and the class limits come from the Monitor API (/monitor/map) as
 * served: national breaks (bbp map_breaks, or the API's quantiles), so a shade
 * means the same amount in SP, MG and Brasil. Nothing here computes a value or
 * a break. Class membership is the Monitor's own classFor, so a zero, a missing
 * value and a value on a break edge read exactly as they do on the Monitor.
 *
 * The colours are SP's: the map palette chosen in "Escala de cores"
 * (MAP_PALETTES), or the colour-vision-safe palette when daltonic is on. A ramp
 * has 8 stops and the map has 5 positive classes, so 5 stops are spread over
 * the whole ramp (0, 2, 4, 5, 7): taking the first five would lose its dark end.
 * The ratio of the two areas is not an amount: it has the Monitor's own two-way
 * colours, orange below 1 and blue above, whatever the palette.
 * A zero and "no value" stay off the ramp. They are apart only where the source
 * serves its zeros (servesZeros); in a crop map they are one class.
 */
import type { MapResponse, Unit } from '@/features/monitor/api/types';
import { CLASS_COLOR, classFor, classKeys } from '@/features/monitor/lib/classes';
import {
  getCvdRamp,
  getPaletteRamp,
  NO_DATA_FILL,
  ZERO_FILL,
  type CvdPaletteId,
  type MapPaletteId,
} from '@/lib/mapMetrics';

export const CROP_CLASS_COUNT = 5;

/**
 * What the bar paints: a /map answer (a PAM crop) or a /feedstock-map answer
 * (herds, aquaculture, urban waste). Both carry values by IBGE code, the served
 * breaks and a unit; only a ratio map (unit "1") classes differently.
 */
export interface PaintMap {
  values: Record<string, number | null>;
  breaks: readonly number[] | null;
  unit: string;
  /** Set on a feedstock map, whose zeros are the source's own. */
  variable?: string;
  unavailable?: MapResponse['unavailable'];
}

/**
 * Whether a 0 is a figure of the source. Herds, aquaculture, urban waste and planted
 * forest serve theirs. A crop map does not: bbp drops the rows that are zero in every
 * source, so a 0 is left only where the other source has a figure (monitor_service),
 * and says no more than a missing row.
 */
const servesZeros = (map: PaintMap) => map.variable !== undefined;

/** classFor only asks whether the map is a ratio; every other unit is a magnitude. */
const classUnit = (unit: string): Unit => (unit === '1' ? '1' : 't');

const isRatio = (map: PaintMap) => map.unit === '1';
/** The five colours of this map, lowest class first. */
const colorsOf = (map: PaintMap, colors: readonly string[]): readonly string[] =>
  isRatio(map) ? classKeys('1').map((key) => CLASS_COLOR[key]) : colors;

/** `n` stops spread over the whole ramp, first and last included. */
export function spreadStops(ramp: readonly string[], n = CROP_CLASS_COUNT): string[] {
  if (ramp.length <= n) return [...ramp];
  return Array.from({ length: n }, (_, i) => ramp[Math.round((i * (ramp.length - 1)) / (n - 1))]);
}

/** The five class colours for the reader's palette settings. */
export function cropClassColors(opts: {
  daltonic: boolean;
  mapPalette?: MapPaletteId;
  cvdPalette?: CvdPaletteId;
}): string[] {
  const ramp = opts.daltonic ? getCvdRamp(opts.cvdPalette) : getPaletteRamp(opts.mapPalette);
  return spreadStops(ramp, CROP_CLASS_COUNT);
}

/** The middle of the five colours, for values that have no classes. */
const FEW_COLOR = 2;
/** The server cuts classes from five positive values up; below that (the Distrito Federal is one municipality) one colour says "has a value". */
export const tooFewToClass = (map: PaintMap): boolean =>
  !map.unavailable && map.unit !== '1' && !map.breaks && Object.values(map.values).some((v) => typeof v === 'number' && v > 0);

/**
 * The fill of each IBGE code, or null while there is nothing to paint (no answer
 * yet, or the API says the view is unavailable). A code the API did not send is
 * "no value": bbp drops all-zero rows, so it cannot be read as a zero.
 */
export function cropFillFor(
  map: PaintMap | undefined,
  colors: readonly string[],
): ((code: string) => string) | null {
  if (!map || map.unavailable) return null;
  const keys = classKeys(classUnit(map.unit));
  const few = tooFewToClass(map);
  const shades = colorsOf(map, colors);
  return (code: string) => {
    if (few) {
      const value = map.values[code];
      if (typeof value === 'number' && value > 0) return colors[FEW_COLOR];
    }
    const cls = classFor(map.values[code], map.breaks, classUnit(map.unit));
    if (cls === 'zero') return servesZeros(map) ? ZERO_FILL : NO_DATA_FILL;
    const index = keys.indexOf(cls);
    return index === -1 ? NO_DATA_FILL : shades[index];
  };
}

export interface CropLegendRow {
  /** `few`: any value, where there are too few of them to class. */
  kind: 'class' | 'few' | 'zero' | 'novalue';
  color: string;
  /** Lower limit (inclusive) and upper limit (exclusive), null when open. */
  from: number | null;
  to: number | null;
}

/** The legend, highest class first like the potential's: the served breaks (when there are any), then zero and no value. A ratio goes from the lowest. A map without any value has the last row only: its breaks are another year's. */
export function cropLegendRows(map: PaintMap, colors: readonly string[]): CropLegendRow[] {
  const none: CropLegendRow = { kind: 'novalue', color: NO_DATA_FILL, from: null, to: null };
  if (!Object.values(map.values).some((v) => typeof v === 'number' && (v !== 0 || isRatio(map) || servesZeros(map)))) return [none];
  const rows: CropLegendRow[] = [];
  const b = map.breaks;
  if (b && b.length === 4) {
    const edges: Array<number | null> = [null, ...b, null];
    const shades = colorsOf(map, colors);
    for (let i = CROP_CLASS_COUNT - 1; i >= 0; i--) {
      rows.push({ kind: 'class', color: shades[i], from: edges[i], to: edges[i + 1] });
    }
    if (isRatio(map)) rows.reverse();
  }
  if (tooFewToClass(map)) rows.push({ kind: 'few', color: colors[FEW_COLOR], from: null, to: null });
  if (servesZeros(map)) rows.push({ kind: 'zero', color: ZERO_FILL, from: 0, to: 0 });
  rows.push(none);
  return rows;
}
