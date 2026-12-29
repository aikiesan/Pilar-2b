/**
 * The header: one grouped navigation for every visitor (Plataforma · Dados ·
 * Método · Sobre), mega-menus that follow the disclosure pattern, a phone menu
 * with the same groups, and the phone bottom bar that opens it.
 *
 * Open mode (NEXT_PUBLIC_DISABLE_AUTH=true, what the public site runs) hands
 * every anonymous visitor the synthetic TEST_USER, so `isAuthenticated` is true
 * for everyone; the navigation must not depend on it.
 */
import React from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import UnifiedHeader from '../UnifiedHeader'
import { useAuth } from '@/contexts/AuthContext'
import { useRealSession } from '@/lib/betaAccess'

let mockPathname = '/'
const mockPush = jest.fn()

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'))
jest.mock('next/image', () => ({ __esModule: true, default: () => null }))
jest.mock('@/navigation', () => ({
  Link: ({ href, children, ...rest }: React.ComponentProps<'a'> & { href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  usePathname: () => mockPathname,
  useRouter: () => ({ push: mockPush }),
}))
jest.mock('@/contexts/AuthContext', () => ({ useAuth: jest.fn() }))
jest.mock('@/lib/betaAccess', () => ({ useRealSession: jest.fn() }))
// Each pulls in data hooks or browser APIs that are beside the point here.
jest.mock('@/components/ui/GlobalSearch', () => ({ __esModule: true, default: () => <span data-testid="site-search" /> }))
jest.mock('@/components/ui/LanguageSwitcher', () => ({ __esModule: true, default: () => null }))
jest.mock('@/components/ui/ThemeToggle', () => ({ ThemeToggle: () => <button type="button">theme</button> }))

const mockedUseAuth = useAuth as jest.MockedFunction<typeof useAuth>
const mockedRealSession = useRealSession as jest.MockedFunction<typeof useRealSession>

const TEST_USER = { id: 'test', email: 'test@example.org', full_name: 'Test User', role: 'user' }

function signIn(user: typeof TEST_USER | null, realSession: boolean) {
  mockedUseAuth.mockReturnValue({
    user,
    isAuthenticated: !!user,
    logout: jest.fn(),
  } as unknown as ReturnType<typeof useAuth>)
  mockedRealSession.mockReturnValue(realSession)
}

const mainNav = () => screen.getByRole('navigation', { name: 'Navegação principal' })
const trigger = (name: string) => within(mainNav()).getByRole('button', { name })

beforeEach(() => {
  mockPathname = '/'
  mockPush.mockClear()
  signIn(TEST_USER, false)
})

describe('UnifiedHeader navigation', () => {
  it('leaves the search to the map\'s own on /map, at every width, and shows the site\'s everywhere else', () => {
    mockPathname = '/pt-BR/map'
    const { unmount } = render(<UnifiedHeader />)
    expect(screen.queryByTestId('site-search')).not.toBeInTheDocument()
    unmount()
    mockPathname = '/pt-BR/data'
    render(<UnifiedHeader />)
    expect(screen.getByTestId('site-search')).toBeInTheDocument()
  })

  it.each([
    ['open mode (synthetic test user, no real session)', TEST_USER, false],
    ['an anonymous visitor with auth enabled', null, false],
    ['a genuinely signed-in account', TEST_USER, true],
  ])('gives %s the same groups and links', (_label, user, realSession) => {
    signIn(user, realSession)
    render(<UnifiedHeader />)
    const nav = mainNav()

    for (const group of ['Plataforma', 'Dados', 'Método', 'Sobre']) {
      expect(trigger(group)).toHaveAttribute('aria-expanded', 'false')
    }
    // Base científica lives in the Método menu now, not in the bar.
    expect(within(nav).queryByRole('link', { name: /Base científica/i })).not.toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: 'Guia' })).toHaveAttribute('href', '/guide')
    expect(within(nav).getByRole('link', { name: 'Mapa' })).toHaveAttribute('href', '/map')
    expect(within(nav).queryByRole('link', { name: 'Hub' })).not.toBeInTheDocument()
  })

  it('opens a group to show its pages, each with a description', async () => {
    const user = userEvent.setup()
    render(<UnifiedHeader />)

    await user.click(trigger('Plataforma'))
    expect(trigger('Plataforma')).toHaveAttribute('aria-expanded', 'true')
    const compare = within(mainNav()).getByRole('link', { name: /Comparar/ })
    expect(compare).toHaveAttribute('href', '/compare')
    expect(compare).toHaveTextContent('Até 4 municípios lado a lado')

    await user.click(trigger('Sobre'))
    expect(trigger('Plataforma')).toHaveAttribute('aria-expanded', 'false')
    // Who CP2b is lives on the CP2b site; the link says so to screen readers.
    const cp2b = within(mainNav()).getByRole('link', { name: 'O CP2b O centro que mantém o PILAR-2b (site do CP2b)' })
    expect(cp2b).toHaveAttribute('href', 'https://cp2b.unicamp.br/sobre')
    expect(within(mainNav()).getByRole('link', { name: /^Contato/ })).toHaveAttribute('href', 'https://cp2b.unicamp.br/contato')
    expect(within(mainNav()).getByRole('link', { name: /Novidades/ })).toHaveAttribute('href', '/patch-notes')
  })

  it('introduces each group beside its pages, with one call to action', async () => {
    const user = userEvent.setup()
    render(<UnifiedHeader />)

    await user.click(trigger('Dados'))
    const panel = document.getElementById(trigger('Dados').getAttribute('aria-controls') as string) as HTMLElement
    expect(panel).toBeVisible()
    expect(within(panel).getByRole('link', { name: /Legenda e códigos/ })).toHaveAttribute('href', '/data/legend')
    // The intro's call to action and the catalogue item both lead to /data.
    expect(within(panel).getAllByRole('link').filter((a) => a.getAttribute('href') === '/data')).toHaveLength(2)
  })

  it('holds the Método pages back until METHOD_PAGES_ENABLED, keeping the public ones', async () => {
    const user = userEvent.setup()
    render(<UnifiedHeader />)

    await user.click(trigger('Método'))
    const panel = document.getElementById(trigger('Método').getAttribute('aria-controls') as string) as HTMLElement
    const hrefs = within(panel).getAllByRole('link').map((a) => a.getAttribute('href'))
    expect(hrefs).toContain('/method/science-base')
    expect(hrefs).toContain('/guide')
    for (const held of ['/method', '/method/fde', '/method/scenarios', '/method/validation']) {
      expect(hrefs).not.toContain(held)
    }
  })

  it('opens with ArrowDown on the first link and closes with Escape, back on the button', async () => {
    const user = userEvent.setup()
    render(<UnifiedHeader />)

    trigger('Sobre').focus()
    await user.keyboard('{ArrowDown}')
    expect(trigger('Sobre')).toHaveAttribute('aria-expanded', 'true')
    await new Promise((resolve) => requestAnimationFrame(resolve))
    expect(within(mainNav()).getByRole('link', { name: /^O CP2b/ })).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(trigger('Sobre')).toHaveAttribute('aria-expanded', 'false')
    expect(trigger('Sobre')).toHaveFocus()
  })

  it('closes when the visitor clicks elsewhere', async () => {
    const user = userEvent.setup()
    render(<UnifiedHeader />)
    await user.click(trigger('Plataforma'))
    await user.click(document.body)
    expect(trigger('Plataforma')).toHaveAttribute('aria-expanded', 'false')
  })

  it('marks the current page, and the group that holds it', async () => {
    mockPathname = '/patch-notes'
    const user = userEvent.setup()
    render(<UnifiedHeader />)
    await user.click(trigger('Sobre'))
    expect(within(mainNav()).getByRole('link', { name: /Novidades/ })).toHaveAttribute('aria-current', 'page')
    // A page of the CP2b site is never the current page here.
    expect(within(mainNav()).getByRole('link', { name: /^O CP2b/ })).not.toHaveAttribute('aria-current')
    expect(trigger('Sobre').className).toContain('font-semibold')
    expect(trigger('Método').className).not.toContain('font-semibold')
  })

  it('marks "Mapa" on the map page, and not the group that also lists it', async () => {
    mockPathname = '/map'
    const user = userEvent.setup()
    render(<UnifiedHeader />)
    expect(within(mainNav()).getByRole('link', { name: 'Mapa' })).toHaveAttribute('aria-current', 'page')
    expect(trigger('Plataforma').className).not.toContain('font-semibold')
    await user.click(trigger('Plataforma'))
    expect(within(mainNav()).getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page')).toHaveLength(1)
  })

  it('marks a child page, not its parent, as current', async () => {
    mockPathname = '/data/legend'
    const user = userEvent.setup()
    render(<UnifiedHeader />)
    await user.click(trigger('Dados'))
    expect(within(mainNav()).getByRole('link', { name: /Legenda e códigos/ })).toHaveAttribute('aria-current', 'page')
    expect(within(mainNav()).getByRole('link', { name: /Catálogo de produtos/ })).not.toHaveAttribute('aria-current')
  })

  it('offers "Login" in open mode instead of the test user\'s account menu', () => {
    render(<UnifiedHeader />)
    // A plain, nofollow /login in the HTML: one URL for crawlers, not one per page.
    const link = screen.getAllByRole('link', { name: 'Login' })[0]
    expect(link).toHaveAttribute('href', '/login')
    expect(link).toHaveAttribute('rel', 'nofollow')
    // Shown on phones too, not only from xl up.
    expect(link.parentElement).not.toHaveClass('hidden')
    expect(screen.queryByText('Test User')).not.toBeInTheDocument()
  })

  it('remembers the page on click, so signing in returns the visitor to it', async () => {
    mockPathname = '/municipalities/pereiras-sp'
    const user = userEvent.setup()
    render(<UnifiedHeader />)
    await user.click(screen.getAllByRole('link', { name: 'Login' })[0])
    expect(mockPush).toHaveBeenCalledWith(`/login?next=${encodeURIComponent('/municipalities/pereiras-sp')}`)
  })
})

describe('UnifiedHeader phone menu', () => {
  const drawer = () => document.getElementById('mobile-menu') as HTMLElement

  it('opens from the bottom bar\'s "Mais", with the same groups', async () => {
    const user = userEvent.setup()
    render(<UnifiedHeader />)

    const bar = screen.getByRole('navigation', { name: 'Atalhos' })
    const more = within(bar).getByRole('button', { name: /Mais/ })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    expect(more).toHaveAttribute('aria-controls', 'mobile-menu')

    await user.click(more)

    expect(more).toHaveAttribute('aria-expanded', 'true')
    for (const heading of ['Plataforma', 'Dados', 'Método', 'Sobre']) {
      expect(within(drawer()).getByRole('heading', { name: heading })).toBeInTheDocument()
    }
    expect(within(drawer()).getByRole('link', { name: /Abrir o mapa/ })).toHaveAttribute('href', '/map')
    const about = within(drawer()).getByRole('link', { name: /^O CP2b/ })
    expect(about).toHaveAttribute('href', 'https://cp2b.unicamp.br/sobre')
    expect(about).toHaveTextContent('O centro que mantém o PILAR-2b')
    expect(within(drawer()).getByRole('link', { name: /Comparar/ })).toHaveTextContent('Até 4 municípios lado a lado')
  })

  it('keeps the header menu button on the full-viewport tools, where the bar is absent', async () => {
    mockPathname = '/map'
    const user = userEvent.setup()
    render(<UnifiedHeader />)

    expect(screen.queryByRole('navigation', { name: 'Atalhos' })).not.toBeInTheDocument()
    const toggle = screen.getByRole('button', { name: 'Abrir menu' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveAttribute('aria-controls', 'mobile-menu')

    await user.click(toggle)
    expect(screen.getByRole('button', { name: 'Fechar menu' })).toHaveAttribute('aria-expanded', 'true')
    expect(within(drawer()).getByRole('heading', { name: 'Método' })).toBeInTheDocument()
  })
})

describe('UnifiedHeader on the map', () => {
  it('offers the theme toggle on ordinary pages', () => {
    mockPathname = '/pt-BR/data'
    render(<UnifiedHeader />)
    expect(screen.getAllByRole('button', { name: 'theme' }).length).toBeGreaterThan(0)
  })

  it('leaves the theme toggle out on /map, which is light only', () => {
    mockPathname = '/pt-BR/map'
    render(<UnifiedHeader />)
    expect(screen.queryByRole('button', { name: 'theme' })).not.toBeInTheDocument()
  })

  it('names the home link by what it shows, then the full name', () => {
    render(<UnifiedHeader />)
    // The product name carries no "Beta" tag any more (Lucas, 2026-12-10); the beta
    // indicators on the data (MG pilot, notices) stay where they are.
    expect(screen.getByRole('link', { name: /^PILAR-2b \(Plataforma Inteligente/ })).toHaveAttribute('href', expect.stringMatching(/\/$|^\/?$/))
  })
})
