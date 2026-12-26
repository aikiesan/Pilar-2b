/** The code table scrolls sideways on phones: its scroll area needs a name of its own. */
import { render, screen } from '@testing-library/react'
import LegendTables from '../LegendTables'

jest.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
  getFormatter: async () => ({ number: String }),
}))

it('names the scroll area apart from the section around it', async () => {
  render(await LegendTables({}))
  expect(screen.getAllByRole('region', { name: 'legend.codes_heading' })).toHaveLength(1)
  expect(screen.getByRole('region', { name: 'legend.codes_caption' })).toHaveAttribute('tabindex', '0')
})
