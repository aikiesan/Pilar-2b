import { symbolSvg } from '@/data/layerSymbols';

/** A layer's symbol as the map draws it, in a box of one width so the names line up. */
export default function LayerSymbol({ id }: { id: string }) {
  // The text is this app's own (data/layerSymbols), never served data.
  return <span aria-hidden="true" className="h-[18px] w-[18px] shrink-0" dangerouslySetInnerHTML={{ __html: symbolSvg(id) }} />;
}
