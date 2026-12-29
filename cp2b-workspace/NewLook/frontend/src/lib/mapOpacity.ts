/**
 * How strongly the thematic colours cover the basemap, one rule for every layer
 * that paints municipalities: São Paulo's, Brasil's and the residue-mix colours.
 */
export const DEFAULT_MAP_OPACITY = 0.55;
/** The slider's range. Below the minimum the classes can no longer be told apart. */
export const MIN_MAP_OPACITY = 0.15;

/** "No data" stays behind the values, at any setting: a grey as strong as they are reads as one more class. */
export const noDataOpacity = (opacity: number): number => opacity * 0.6;
