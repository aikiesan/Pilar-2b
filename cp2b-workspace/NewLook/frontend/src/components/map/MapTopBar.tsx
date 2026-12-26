'use client';

/**
 * The place control (PlaceBar: path and search), in the middle of the
 * site header (md and up), so nothing but results floats over the map. The
 * header offers an empty slot on /map (mapBarSlot); on a page without it the
 * bar is drawn where it is mounted, over the map.
 */
import { useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { MAP_BAR_SLOT_ID } from '@/components/layout/mapBarSlot';

const noChange = () => () => {};
const findSlot = () => document.getElementById(MAP_BAR_SLOT_ID);

export default function MapTopBar({ children }: { children: ReactNode }) {
  const slot = useSyncExternalStore(noChange, findSlot, () => null);
  const bar = (
    <div className="h-[34px] w-full min-w-0 max-w-[760px] [@media(pointer:coarse)]:h-11">
      {children}
    </div>
  );
  return slot ? createPortal(bar, slot) : bar;
}
