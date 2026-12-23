'use client';

/**
 * Biomethane in millions of m³ a year, as the ranking, the cards and Projeto
 * write it: "121", "94,4", "0,8". An amount that would read 0,0 says "<0,1";
 * a served zero is 0.
 */
import { useCallback } from 'react';
import { useFormat } from '@/hooks/useFormat';

export function useMillions(): (m3: number) => string {
  const { number } = useFormat();
  return useCallback(
    (m3: number) => {
      if (m3 === 0) return number(0, { decimals: 0 });
      const millions = m3 / 1e6;
      if (millions < 0.05) return `<${number(0.1, { decimals: 1 })}`;
      return number(millions, { decimals: millions < 99.95 ? 1 : 0 });
    },
    [number],
  );
}
