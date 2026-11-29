/**
 * The calculator opened from a municipality profile (PR 4 design,
 * "Calculadora"): `?m=<ibge>&a=<activity>` chooses the place and the activity,
 * never a quantity; anything else opens it as before.
 */
import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import BiogasCalculator from './BiogasCalculator'
import { fetchSpMunicipalities } from '../calculatorApi'

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'))
jest.mock('../calculatorApi', () => ({ fetchSpMunicipalities: jest.fn(), submitLead: jest.fn() }))
// The page's query, as the App Router would give it.
jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }))
const fetchMunicipalities = fetchSpMunicipalities as jest.MockedFunction<typeof fetchSpMunicipalities>

function open(query: string) {
  window.history.pushState({}, '', `/calculator${query}`)
  return render(<BiogasCalculator />)
}
const skip = () => fireEvent.click(screen.getByRole('button', { name: /Pular/ }))

describe('BiogasCalculator opened from a link', () => {
  beforeEach(() => {
    fetchMunicipalities.mockReset()
    fetchMunicipalities.mockResolvedValue([
      { id: 1, municipality_name: 'Campinas', ibge_code: '3509502' },
      { id: 2, municipality_name: 'Itaberá', ibge_code: '3521705' },
    ])
  })
  afterEach(() => window.history.pushState({}, '', '/'))

  it('?m=3521705&a=soy pre-selects Itaberá and soy, with no quantity', async () => {
    open('?m=3521705&a=soy')
    expect(await screen.findByText('✓ Itaberá')).toBeInTheDocument()
    skip()
    expect(screen.getByRole('button', { name: /Trocar/ })).toBeInTheDocument()
    expect(screen.getByText('Soja')).toBeInTheDocument()
    expect(screen.queryByDisplayValue(/^[1-9]/)).toBeNull()
  })

  it('?m=3106200&a=foo opens as today', async () => {
    open('?m=3106200&a=foo')
    const municipality = await screen.findByLabelText(/Município/)
    await waitFor(() => expect(municipality).toBeEnabled())
    expect(municipality).toHaveValue('')
    skip()
    expect(screen.queryByRole('button', { name: /Trocar/ })).toBeNull()
  })

  it('opens as today without parameters', async () => {
    open('')
    const municipality = await screen.findByLabelText(/Município/)
    await waitFor(() => expect(municipality).toBeEnabled())
    expect(municipality).toHaveValue('')
    skip()
    expect(screen.queryByRole('button', { name: /Trocar/ })).toBeNull()
  })
})
