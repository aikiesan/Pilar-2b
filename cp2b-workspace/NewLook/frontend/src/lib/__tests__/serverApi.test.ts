import { countFrom, serverApiBase, serverGetStatus } from '../serverApi'

describe('serverApiBase', () => {
  const env = process.env
  afterEach(() => {
    process.env = env
  })

  it('prefers API_INTERNAL_URL', () => {
    process.env = { ...env, API_INTERNAL_URL: 'http://10.0.0.2:8001/', NEXT_PUBLIC_API_URL: 'http://x' }
    expect(serverApiBase()).toBe('http://10.0.0.2:8001')
  })

  it('uses an absolute NEXT_PUBLIC_API_URL, but not a relative one', () => {
    process.env = { ...env, API_INTERNAL_URL: '', NEXT_PUBLIC_API_URL: 'http://localhost:8000' }
    expect(serverApiBase()).toBe('http://localhost:8000')
    process.env = { ...env, API_INTERNAL_URL: '', NEXT_PUBLIC_API_URL: '/pilar2b' }
    expect(serverApiBase()).toBe('http://127.0.0.1:8001')
  })
})

describe('countFrom', () => {
  it('keeps non-negative integers only', () => {
    expect(countFrom(645)).toBe(645)
    expect(countFrom(0)).toBe(0)
    expect(countFrom(-1)).toBeNull()
    expect(countFrom(1.5)).toBeNull()
    expect(countFrom('645')).toBeNull()
    expect(countFrom(undefined)).toBeNull()
  })
})

describe('serverGetStatus', () => {
  const realFetch = global.fetch
  afterEach(() => {
    global.fetch = realFetch
  })

  it('gives the HTTP status, so a 404 is told apart from an outage', async () => {
    global.fetch = jest.fn(async () => ({ status: 404 })) as unknown as typeof fetch
    expect(await serverGetStatus('/municipalities/9999999/metrics')).toBe(404)
  })

  it('is null when the API does not answer', async () => {
    global.fetch = jest.fn(async () => {
      throw new Error('timeout')
    }) as unknown as typeof fetch
    expect(await serverGetStatus('/municipalities/3160603/metrics')).toBeNull()
  })
})
