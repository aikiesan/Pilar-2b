/**
 * The calculator's municipality list: the whole national list is asked for,
 * since the endpoint orders all 5,571 alphabetically and a cap of 1,000 cut
 * most of SP, and only SP is kept (the calculator prices energy and diesel for
 * SP, and names repeat across states).
 */
import { fetchSpMunicipalities } from './calculatorApi'

const row = (id: number, ibge_code: string) => ({ id, municipality_name: `M${id}`, ibge_code })

describe('fetchSpMunicipalities', () => {
  const realFetch = global.fetch
  afterEach(() => {
    global.fetch = realFetch
  })

  it('asks for the whole list and keeps SP only', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: [row(1, '3521705'), row(2, '3106200'), row(3, '3557105')] }),
    })
    global.fetch = fetchMock as unknown as typeof fetch
    const list = await fetchSpMunicipalities()
    expect(fetchMock.mock.calls[0][0]).toContain('limit=6000')
    expect(list.map((m) => m.ibge_code)).toEqual(['3521705', '3557105'])
  })

  it('is empty when the request fails', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false }) as unknown as typeof fetch
    expect(await fetchSpMunicipalities()).toEqual([])
  })
})
