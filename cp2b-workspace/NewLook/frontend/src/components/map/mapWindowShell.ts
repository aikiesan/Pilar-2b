/**
 * The shell every map tool window shares (Land around, Compare, Cross data,
 * Gather, Find similar, Truck reach): one place for where it sits and how big
 * it may grow.
 *
 * Portrait (phones): a bottom sheet at most 55% of the map tall, standing on
 * the Filters and Layers bar instead of under it. The bar's height is
 * `--map-bottom-bar`, which MobileBottomSheet keeps up to date.
 *
 * Landscape (every desktop): the one result slot, at the map's top right. The
 * picked place's card (MAP_CARD_CLASS) and profile (MAP_PLACE_CLASS) use the same slot; a place
 * and a tool never show together, so nothing stacks there. Its top and foot
 * are `--map-slot-top` and `--map-slot-foot` (.map-area in globals.css): the
 * map's top from md up, where the scope and the search are in the site header,
 * and always clear of the zoom at the bottom right. Below md the row over the
 * map wraps, so its bottom edge is measured, not assumed: MapComponent keeps
 * `--map-top-clear` (the row's bottom plus a gap) on the map's container.
 *
 * Kept in components/map so Tailwind's content scan sees the class names.
 */
import { useCallback, useRef } from 'react';

const SHELL =
  'map-scroll surface-light absolute z-[1101] map-window flex flex-col overflow-y-auto border-line bg-paper text-ink ' +
  'inset-x-0 bottom-[var(--map-bottom-bar,0px)] max-h-[55%] border-t ' +
  'landscape:inset-x-auto landscape:bottom-auto landscape:right-3 landscape:top-[var(--map-slot-top,4rem)] landscape:z-[999] ' +
  'landscape:max-h-[calc(100%-var(--map-slot-top,4rem)-var(--map-slot-foot,1rem))] landscape:border';

/** The tool window shell, 340 px wide on desktops. */
export const MAP_WINDOW_CLASS = `${SHELL} landscape:w-[340px]`;

/** The same shell, 380 px wide, for Compare's two columns. */
export const MAP_WINDOW_WIDE_CLASS = `${SHELL} landscape:w-[380px]`;

/** The picked place's full profile (md and up), in the same slot. */
export const MAP_PLACE_CLASS =
  'map-scroll surface-light absolute right-3 top-[var(--map-slot-top,4rem)] z-[1000] w-[340px] max-w-[calc(100%-1.5rem)] ' +
  'max-h-[calc(100%-var(--map-slot-top,4rem)-var(--map-slot-foot,1rem))] overflow-y-auto overscroll-contain ' +
  'rounded-xl border border-line bg-paper text-ink map-card';

/** The picked place's short card: the same corner, 256 px wide. */
export const MAP_CARD_CLASS =
  'surface-light absolute right-3 top-[var(--map-slot-top,4rem)] z-[1000] w-[256px] max-w-[calc(100%-1.5rem)] ' +
  'rounded-xl border border-line bg-paper text-ink map-card';

/** Space between the control row and a window under it. */
const TOP_GAP_PX = 8;

/**
 * Watches an element's size for as long as it is on the page, and undoes
 * `cleanup` when it leaves. A callback ref, so it works for elements that
 * appear after the first render.
 */
function useMeasuredRef(measure: (el: HTMLElement) => void, cleanup: (el: HTMLElement) => void) {
  const stop = useRef<(() => void) | null>(null);
  return useCallback(
    (el: HTMLElement | null) => {
      stop.current?.();
      stop.current = null;
      if (!el) return;
      measure(el);
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => measure(el));
      observer.observe(el);
      stop.current = () => {
        observer.disconnect();
        cleanup(el);
      };
    },
    // measure and cleanup are module-level functions below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
}

const setTopClear = (row: HTMLElement) =>
  row.parentElement?.style.setProperty('--map-top-clear', `${row.offsetTop + row.offsetHeight + TOP_GAP_PX}px`);
const clearTopClear = (row: HTMLElement) => row.parentElement?.style.removeProperty('--map-top-clear');

/**
 * A ref for the control row: keeps `--map-top-clear` on its container, the
 * row's bottom edge plus a gap, as the row wraps, unwraps or gains a line of
 * layer alerts.
 */
export function useTopRowClearance() {
  return useMeasuredRef(setTopClear, clearTopClear);
}

const setBottomBar = (bar: HTMLElement) =>
  document.documentElement.style.setProperty('--map-bottom-bar', `${bar.offsetHeight}px`);
const clearBottomBar = () => document.documentElement.style.removeProperty('--map-bottom-bar');

/**
 * A ref for the phones' Filters and Layers bar: keeps `--map-bottom-bar` on
 * the page, the bar's height (0 where it is hidden), so the tool sheets and
 * the profile stand on it.
 */
export function useBottomBarHeight() {
  return useMeasuredRef(setBottomBar, clearBottomBar);
}
