'use client';

import { useSyncExternalStore } from 'react';

/** Subscribes to a CSS media query. `serverValue` is what SSR and the first
 * client render assume, so hydration never mismatches. */
export function useMediaQuery(query: string, serverValue = false): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => serverValue,
  );
}

export const DESKTOP_QUERY = '(min-width: 1024px)';

/** False during SSR and the hydration render, true afterwards. Use it to
 * read localStorage-persisted UI state without a hydration mismatch. */
export function useMounted(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}
