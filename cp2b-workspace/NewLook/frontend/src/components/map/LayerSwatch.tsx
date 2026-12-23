import { layerSwatch } from '@/data/layerSwatches';

/** A layer's mark on the map (dot, line or area), in a box of one width so the names line up. */
export default function LayerSwatch({ id }: { id: string }) {
  const swatch = layerSwatch(id);
  return (
    <span aria-hidden="true" className="inline-flex h-4 w-4 shrink-0 items-center justify-center">
      {swatch?.kind === 'point' && (
        <span className="h-2.5 w-2.5 rounded-full rounded-lg border border-line-strong/40" style={{ backgroundColor: swatch.color }} />
      )}
      {swatch?.kind === 'line' && <span className="h-[3px] w-4 rounded-full" style={{ backgroundColor: swatch.color }} />}
      {swatch?.kind === 'area' && (
        <span className="h-3 w-3 rounded-[3px] border-[1.5px]" style={{ borderColor: swatch.color, backgroundColor: `${swatch.color}2E` }} />
      )}
    </span>
  );
}
