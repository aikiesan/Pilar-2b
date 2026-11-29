/**
 * "O que produz": the largest crops of the last PAM (tonnes) and the herds of
 * the last PPM (head). A crop with no name in the catalogs is left out, never
 * shown by its code; an empty card is left out.
 */
import React from 'react'
import { render, screen, within } from '@testing-library/react'
import fixture from '@/lib/__tests__/fixtures/profile-3521705.json'
import { profileDataFrom, type ProfileProduction } from '@/lib/profileData'
import ProductionSection, { type ProductionLabels } from '../ProductionSection'

const production = profileDataFrom(fixture)!.production!
const fmt = (n: number) => new Intl.NumberFormat('pt-BR').format(Math.round(n))
const NAMES: Record<string, string> = {
  pam_soja_em_grao: 'Soja', pam_milho_em_grao: 'Milho', pam_trigo_em_grao: 'Trigo', pam_laranja: 'Laranja',
  pam_feijao_em_grao: 'Feijão', pam_batata_inglesa: 'Batata',
}
const labels: ProductionLabels = {
  eyebrow: 'O que produz',
  cropsTitle: (year) => `Lavouras, ${year}`,
  cropsCaption: 'Toneladas colhidas',
  tonnes: (v) => `${v} t`,
  herdsTitle: (year) => (year ? `Rebanhos, ${year}` : 'Rebanhos'),
  herdsCaption: 'Cabeças',
  herd: (k) => ({ bovino: 'Bovinos', galinaceos_total: 'Galináceos', suino_total: 'Suínos' })[k],
  cropsSource: 'Fonte: IBGE, PAM',
  herdsSource: 'Fonte: IBGE, PPM',
}

function draw(p: ProfileProduction = production) {
  return render(
    <ProductionSection
      production={p}
      cropLabel={(key) => NAMES[key] ?? null}
      headline="Soja, milho e trigo lideram a colheita"
      lede="Itaberá colheu 163.463 toneladas de soja em 2023."
      labels={labels}
      fmt={fmt}
    />,
  )
}

describe('ProductionSection', () => {
  it('lists the six largest crops in tonnes', () => {
    draw()
    expect(screen.getByRole('heading', { level: 2, name: 'Soja, milho e trigo lideram a colheita' })).toBeInTheDocument()
    const crops = screen.getByRole('list', { name: 'Lavouras, 2023' })
    const rows = within(crops).getAllByRole('listitem')
    expect(rows).toHaveLength(6)
    expect(rows[0]).toHaveTextContent('Soja')
    expect(rows[0]).toHaveTextContent('163.463 t')
  })

  it('shows the herds served, with their year', () => {
    draw()
    expect(screen.getByRole('heading', { level: 3, name: 'Rebanhos, 2024' })).toBeInTheDocument()
    expect(screen.getByText('Bovinos').closest('div')).toHaveTextContent('20.700')
    expect(screen.getByText('Suínos').closest('div')).toHaveTextContent('5.125')
    expect(screen.getByText('Galináceos').closest('div')).toHaveTextContent('13.000')
  })

  it('leaves out a crop without a name', () => {
    draw({ ...production, crops: [{ key: 'pam_xyz', t: 999 }, ...production.crops.slice(0, 1)] })
    expect(screen.queryByText(/pam_xyz/)).toBeNull()
    expect(within(screen.getByRole('list', { name: 'Lavouras, 2023' })).getAllByRole('listitem')).toHaveLength(1)
  })

  it('leaves out the herds card without herds', () => {
    draw({ ...production, herds: null })
    expect(screen.queryByText(/Rebanhos/)).toBeNull()
  })

  it('leaves out the crops card without crops', () => {
    draw({ ...production, crops: [] })
    expect(screen.queryAllByRole('list', { name: 'Lavouras, 2023' })).toHaveLength(0)
  })
})
