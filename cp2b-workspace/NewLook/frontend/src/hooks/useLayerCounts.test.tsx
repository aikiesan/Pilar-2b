/** The counts beside each layer: the country's from the index, a place's from what the map draws there. */
import React from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useLayerCounts } from './useLayerCounts';

const point = (uf: string) => ({ type: 'Feature', properties: { uf }, geometry: { type: 'Point', coordinates: [0, 0] } });
const asked = () => (global.fetch as jest.Mock).mock.calls.map(([url]) => String(url));
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
);

beforeEach(() => {
  global.fetch = jest.fn(async (url: string) => ({
    ok: true,
    json: async () =>
      String(url).endsWith('/layers')
        ? { layers: [{ layer_id: 'biogas_plant', features: 3 }] }
        : { features: [point('PR'), point('SC'), point('SP')].filter((f) => !String(url).includes('uf=') || String(url).endsWith(`uf=${f.properties.uf}`)) },
  })) as unknown as typeof fetch;
});

describe('useLayerCounts', () => {
  it('counts a state with the state’s own request', async () => {
    const { result } = renderHook(() => useLayerCounts('PR', ['biogas_plant']), { wrapper });
    await waitFor(() => expect(result.current.counts.biogas_plant).toBe(1));
    expect(asked().some((u) => u.endsWith('biogas_plant/geojson?uf=PR'))).toBe(true);
  });

  it('counts a region as the sum of its states, from the country’s layer', async () => {
    const { result } = renderHook(() => useLayerCounts('sul', ['biogas_plant']), { wrapper });
    await waitFor(() => expect(result.current.counts.biogas_plant).toBe(2));
    expect(asked().some((u) => u.includes('region='))).toBe(false);
  });
});
