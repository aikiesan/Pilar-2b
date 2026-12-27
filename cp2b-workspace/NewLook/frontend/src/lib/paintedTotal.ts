/**
 * The total of what the map paints, for the Potencial tab: the metric's own
 * accessor over the municipalities drawn, as the colours and their classes use
 * it (MunicipalityLayer, scaleBreaks). A municipality without a value is left
 * out and counted apart, never summed as zero; with none, there is no total.
 */
import type { MapScenarioKey } from '@/data/scenarioFactors';
import { DISPLAY_METRICS, getMetricSpec, type MetricContext } from '@/lib/mapMetrics';
import { RESIDUE_META } from '@/lib/residueMeta';
import type { DisplayMetric, MunicipalityFeature } from '@/types/geospatial';
import type { ResidueType } from '@/types/map';

export interface PaintedTotal {
  /** In the metric's yearly unit; null when no municipality has a value. */
  value: number | null;
  counted: number;
}

export function paintedTotal(features: readonly MunicipalityFeature[], metric: DisplayMetric, context: MetricContext): PaintedTotal {
  const spec = getMetricSpec(metric);
  let value = 0;
  let counted = 0;
  for (const { properties } of features) {
    const raw = spec.rawValue(properties, context).value;
    if (raw === null) continue;
    value += raw;
    counted += 1;
  }
  return { value: counted > 0 ? value : null, counted };
}

/**
 * The metric to show a new pick in: the reader's own where the pick has a value
 * of it, else the first of the metrics on offer that has one there (sewage has
 * no tonnage). With no data in any, or before it came, the reader's stays.
 */
export function metricWithData(features: readonly MunicipalityFeature[], metric: DisplayMetric, context: MetricContext): DisplayMetric {
  const has = (m: DisplayMetric) => paintedTotal(features, m, context).counted > 0;
  return has(metric) ? metric : (DISPLAY_METRICS.find(has) ?? metric);
}

/** The residues no municipality has a value of, for the metric; none while there is no data to tell by. */
export function residuesWithoutData(features: readonly MunicipalityFeature[], metric: DisplayMetric, scenario: MapScenarioKey): ReadonlySet<ResidueType> {
  if (features.length === 0) return new Set();
  const spec = getMetricSpec(metric);
  return new Set(
    RESIDUE_META.map((r) => r.value).filter(
      (r) => !features.some((f) => spec.rawValue(f.properties, { biomassType: 'total', selectedResidues: [r], scenario }).value !== null),
    ),
  );
}
