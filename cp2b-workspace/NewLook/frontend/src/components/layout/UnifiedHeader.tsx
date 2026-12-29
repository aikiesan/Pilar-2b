'use client'

/**
 * PILAR-2b — header, the same on every page.
 *
 * Paper bar with a hairline rule (earth identity). Four mega-menus, from the
 * redesign's navigation (siteNav.ts), then the guide:
 *   Mapa  Plataforma ▾  Dados ▾  Método ▾  Sobre ▾  Guia        search  EN/PT  theme  Entrar
 * One thin line of plain links (56 px, --header-height in globals.css): nothing
 * in it is filled, so the page below keeps the attention. "Mapa" shows from
 * 640 px; phones have it in the bottom bar. On the home page the bar is clear
 * over the hero video until the reader scrolls or opens a menu.
 * each opening a full-width panel with a short introduction and its pages,
 * one line of description each. From 1280 px the full bar shows; below it the
 * menu button opens the same groups as hairline lists, and phones get a
 * bottom bar (Mapa · Municípios · Dados · Mais) whose "Mais" opens that menu.
 *
 * WCAG 2.1 AA: menus follow the disclosure pattern (NavDropdown), the phone
 * menu toggles with aria-expanded / aria-controls, every target is at least
 * 44 px tall on phones.
 */

import React, { useCallback, useState, useSyncExternalStore } from 'react'
import { Link, usePathname, useRouter } from '@/navigation'
import Image from 'next/image'
import { useTranslations } from 'next-intl'
import { ArrowRight, ChevronDown, LogOut, Menu, Settings, User, X } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useRealSession } from '@/lib/betaAccess'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import LanguageSwitcher from '@/components/ui/LanguageSwitcher'
import GlobalSearch from '@/components/ui/GlobalSearch'
import NavDropdown from '@/components/layout/NavDropdown'
import MobileTabBar from '@/components/layout/MobileTabBar'
import NavLink from '@/components/layout/NavLink'
import { GUIDE_LINK, NAV_GROUPS, currentNavHref, type NavGroup, type NavGroupId, type NavLeaf } from '@/components/layout/siteNav'
import { isFullViewport } from '@/components/layout/fullViewport'
import { MAP_BAR_SLOT_ID } from '@/components/layout/mapBarSlot'
import { logger } from '@/lib/logger'
import { loginHref } from '@/lib/authRedirect'
import { withBasePath } from '@/lib/basePath'
import { CP2B_SITE } from '@/config/contact'

// The account UI keys off a REAL session, not `isAuthenticated`: in open mode
// (NEXT_PUBLIC_DISABLE_AUTH=true) every visitor is the synthetic TEST_USER, so
// `isAuthenticated` is true for anonymous traffic and would show a name and a
// logout button to the whole internet. Keyed this way, an anonymous visitor
// sees a plain "sign in" button, and only a genuinely signed-in account gets
// the menu. Navigation is the same for everyone.

// Whether the page is still at its top: the home bar is clear only there.
function subscribeScroll(onChange: () => void) {
  window.addEventListener('scroll', onChange, { passive: true })
  return () => window.removeEventListener('scroll', onChange)
}
const atPageTop = () => window.scrollY < 24

export default function UnifiedHeader() {
  const pathname = usePathname()
  const router = useRouter()
  const { user, logout } = useAuth()
  const hasRealSession = useRealSession()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  // The open mega-menu, "on" the route it was opened on: navigating anywhere
  // (a link chosen, back/forward) closes it without an effect.
  const [openMenu, setOpenMenu] = useState<{ id: NavGroupId; on: string } | null>(null)
  const t = useTranslations('common')
  const tWay = useTranslations('wayfinding')
  const fullViewport = isFullViewport(pathname)
  const hasTabBar = !fullViewport
  const atTop = useSyncExternalStore(subscribeScroll, atPageTop, () => true)

  // The sign-in link renders as a plain /login (rel=nofollow): with ?next=<page>
  // in the href every page of the site handed crawlers its own noindex login
  // URL. The way back is added on the click instead; a new tab (modifier or
  // middle click) opens the plain login, which returns to the map.
  const goToLogin = useCallback(
    (event: React.MouseEvent<HTMLAnchorElement>) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      router.push(loginHref(pathname))
    },
    [router, pathname],
  )

  const setGroupOpen = useCallback(
    (id: NavGroupId, open: boolean) =>
      setOpenMenu((current) => (open ? { id, on: pathname } : current?.id === id ? null : current)),
    [pathname]
  )

  const handleLogout = async () => {
    try {
      await logout()
      setUserMenuOpen(false)
    } catch (error) {
      logger.error('Logout error:', error)
    }
  }

  const current = currentNavHref(pathname)
  const isActive = (href: string) => href === current
  const anyMenuOpen = (openMenu !== null && openMenu.on === pathname) || mobileMenuOpen || userMenuOpen
  // Clear over the home hero; solid as soon as the page moves or a menu opens.
  const overHero = pathname === '/' && atTop && !anyMenuOpen

  const toItems = (group: NavGroup) =>
    group.items.map(({ href, labelKey, descriptionKey, icon: Icon }) => ({
      href,
      label: t(`nav.${labelKey}`),
      description: descriptionKey ? t(`nav_descriptions.${descriptionKey}`) : undefined,
      icon: <Icon className="h-4 w-4" />,
      // The map has its own link in the bar, which is the one marked.
      active: href !== '/map' && isActive(href),
    }))

  const plainLink = (active: boolean) =>
    `flex h-header items-center px-3 text-sm whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset ${
      overHero ? 'focus-visible:ring-white' : 'focus-visible:ring-terra-600 dark:focus-visible:ring-terra-400'
    } ${
      active
        ? `font-semibold ${overHero ? 'text-white' : 'text-terra-600 dark:text-terra-400'}`
        : overHero
          ? 'text-white/85 hover:text-white'
          : 'text-ink hover:text-terra-600 dark:hover:text-terra-400'
    }`

  // The one filled control in the header, so visitors find where to sign in or ask for access.
  const loginButton = `bg-gradient-to-b from-terra-500 to-terra-600 font-semibold text-white hover:from-terra-600 hover:to-terra-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
    overHero ? 'focus-visible:ring-white focus-visible:ring-offset-transparent' : 'focus-visible:ring-terra-600 focus-visible:ring-offset-paper dark:focus-visible:ring-terra-400'
  }`

  const mobileRow = (active: boolean) =>
    `flex min-h-[48px] items-center gap-3 border-l-2 px-4 py-3 text-base ${
      active
        ? 'border-terra-600 dark:border-terra-400 bg-paper-sunken text-terra-700 dark:text-terra-300'
        : 'border-transparent text-ink hover:bg-paper-sunken'
    }`

  const mobileLeaf = (item: NavLeaf) => (
    <NavLink
      href={item.href}
      className={mobileRow(isActive(item.href))}
      aria-current={isActive(item.href) ? 'page' : undefined}
      onClick={() => setMobileMenuOpen(false)}
    >
      <span className="shrink-0 text-ink-muted" aria-hidden="true"><item.icon className="h-4 w-4" /></span>
      <span className="min-w-0">
        <span className="block font-medium">{t(`nav.${item.labelKey}`)}</span>
        {item.descriptionKey && (
          <span className="block text-xs text-ink-muted">{t(`nav_descriptions.${item.descriptionKey}`)}</span>
        )}
      </span>
    </NavLink>
  )

  return (
    <>
      {/* Click-outside overlay for the phone menu and the account menu. */}
      {(userMenuOpen || mobileMenuOpen) && (
        <div
          className="fixed inset-0 bg-black/20 z-40"
          onClick={() => {
            setUserMenuOpen(false)
            setMobileMenuOpen(false)
          }}
          aria-hidden="true"
        />
      )}

      <header
        data-over-hero={overHero || undefined}
        className={`sticky top-0 z-50 border-b transition-colors duration-300 ${
          overHero
            ? 'border-transparent bg-transparent text-white'
            : 'border-line bg-paper-raised/95 backdrop-blur-sm'
        }`}
      >
        <nav className="max-w-full mx-auto px-3 sm:px-6 lg:px-8" aria-label={tWay('main_nav')}>
          <div className="flex items-center justify-between h-header gap-2 sm:gap-4">
            {/* Logo: the CP2b mark leads to the CP2b site; the PILAR-2b name to
                this platform's home. */}
            <div className="flex flex-shrink-0 items-center gap-1.5 sm:gap-3">
              {/* Official CP2b logo: positive on the light header, negative on
                  the dark one (manual 1.7), never recoloured. */}
              <a
                href={CP2B_SITE}
                aria-label={t('logo_cp2b_link')}
                className="rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-terra-600 focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
              >
                <Image
                  src={withBasePath('/images/cp2b-logo.svg')}
                  alt=""
                  width={84}
                  height={32}
                  unoptimized
                  className={overHero ? 'hidden' : 'block dark:hidden'}
                  style={{ height: 'auto' }}
                  priority
                />
                <Image
                  src={withBasePath('/images/cp2b-logo-negativo.svg')}
                  alt=""
                  width={84}
                  height={32}
                  unoptimized
                  className={overHero ? 'block' : 'hidden dark:block'}
                  style={{ height: 'auto' }}
                  priority
                />
              </a>
              <span aria-hidden="true" className={`h-5 w-px ${overHero ? 'bg-white/35' : 'bg-line'}`} />
              {/* Named by what it shows, "PILAR-2b", then the full name (WCAG 2.5.3). */}
              <Link
                href="/"
                className="flex items-center gap-2 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-terra-600 focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
              >
                <span className={`text-base font-bold tracking-tight ${overHero ? 'text-white' : 'text-ink'}`}>PILAR-2b</span>
                <span className="sr-only">({t('logo_home_hint')})</span>
              </Link>
            </div>

            {/* The map, a plain link from 640 px; the other pages from xl. */}
            <div className="hidden sm:flex flex-1 items-center">
              <Link
                href="/map"
                className={`tour-map ${plainLink(isActive('/map'))}`}
                aria-current={isActive('/map') ? 'page' : undefined}
              >
                {t('nav.map')}
              </Link>
              <div className="hidden xl:flex items-center">
                {NAV_GROUPS.map((group) => (
                  <NavDropdown
                    key={group.id}
                    label={t(`nav.${group.labelKey}`)}
                    intro={{
                      lede: t(`nav_intro.${group.id}.lede`),
                      cta: group.introCtaKey ? t(`nav.${group.introCtaKey}`) : t(`nav_intro.${group.id}.cta`),
                      href: group.introHref,
                    }}
                    items={toItems(group)}
                    open={openMenu?.id === group.id && openMenu.on === pathname}
                    onOpenChange={(open) => setGroupOpen(group.id, open)}
                    triggerClassName={group.tourClass}
                    onDark={overHero}
                  />
                ))}
                <Link
                  href={GUIDE_LINK.href}
                  className={plainLink(isActive(GUIDE_LINK.href))}
                  aria-current={isActive(GUIDE_LINK.href) ? 'page' : undefined}
                >
                  {t(`nav.${GUIDE_LINK.labelKey}`)}
                </Link>
              </div>
            </div>
            {/* /map draws its scope and municipality search here (components/map/MapTopBar). */}
            {fullViewport && <div id={MAP_BAR_SLOT_ID} className="hidden min-w-0 flex-[2] justify-center md:flex" />}

            <div className="flex items-center gap-1 xl:gap-2">
              {/* Global Search: in the bar at every width, phones included. One
                  instance only, since it listens for "/" on the whole window.
                  Not on /map, whose own search answers "/". */}
              {!fullViewport && <GlobalSearch onDark={overHero} />}

              <div className="hidden xl:flex items-center gap-1">
                <LanguageSwitcher variant={overHero ? 'dark' : 'light'} />
                {/* The map is light only (its windows pin the light tokens), so no toggle there. */}
                {!fullViewport && <ThemeToggle variant={overHero ? 'dark' : 'light'} />}
              </div>

              {/* Signed out, "Login" stays in the bar at every width. */}
              <div className={`items-center ${hasRealSession && user ? 'hidden xl:flex' : 'flex'}`}>
                {hasRealSession && user ? (
                  <div className="relative">
                    <button
                      onClick={() => setUserMenuOpen(!userMenuOpen)}
                      className={`flex items-center gap-2 px-3 py-2 text-sm rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-terra-600 ${overHero ? 'text-white hover:bg-white/10' : 'text-ink hover:bg-paper-sunken'}`}
                      aria-expanded={userMenuOpen}
                      aria-haspopup="true"
                    >
                      <User className="h-5 w-5" aria-hidden="true" />
                      <span className="max-w-[120px] truncate">{user.full_name || user.email?.split('@')[0]}</span>
                      <ChevronDown className={`h-4 w-4 transition-transform ${userMenuOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                    </button>
                    {userMenuOpen && (
                      <div className="absolute right-0 mt-2 w-48 bg-paper-raised rounded shadow-xl py-1 z-50 border border-line" role="menu" aria-orientation="vertical">
                        <div className="px-4 py-2 border-b border-line">
                          <p className="text-sm font-medium text-ink truncate">{user.full_name || t('auth.user')}</p>
                          <p className="text-xs text-ink-muted truncate">{user.email}</p>
                          <p className="text-xs text-terra-600 dark:text-terra-400 mt-1">
                            {user.role === 'admin' ? t('auth.admin') : t('auth.authenticated')}
                          </p>
                        </div>
                        <Link
                          href="/settings"
                          className="flex items-center gap-2 px-4 py-2 text-sm text-ink hover:bg-paper-sunken"
                          role="menuitem"
                          onClick={() => setUserMenuOpen(false)}
                        >
                          <Settings className="h-4 w-4" aria-hidden="true" />
                          {t('auth.settings')}
                        </Link>
                        <button
                          onClick={handleLogout}
                          className="flex items-center gap-2 w-full px-4 py-2 text-sm text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20"
                          role="menuitem"
                        >
                          <LogOut className="h-4 w-4" aria-hidden="true" />
                          {t('auth.logout')}
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <Link href="/login" rel="nofollow" onClick={goToLogin} className={`inline-flex h-8 items-center whitespace-nowrap rounded-md px-3 text-sm sm:ml-1 sm:px-4 xl:ml-2 [@media(pointer:coarse)]:h-11 ${loginButton}`}>
                    {t('auth.login')}
                  </Link>
                )}
              </div>

              {/* Menu button (below xl). Phones reach the menu through the
                  bottom bar's "Mais" instead, except on the full-viewport tools. */}
              <div className={hasTabBar ? 'hidden md:block xl:hidden' : 'xl:hidden'}>
                <button
                  onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                  className={`inline-flex h-11 w-11 items-center justify-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-terra-600 ${overHero ? 'text-white hover:bg-white/10' : 'text-ink hover:bg-paper-sunken'}`}
                  aria-expanded={mobileMenuOpen}
                  aria-controls="mobile-menu"
                  aria-label={mobileMenuOpen ? t('menu.close') : t('menu.open')}
                >
                  {mobileMenuOpen ? <X className="h-6 w-6" aria-hidden="true" /> : <Menu className="h-6 w-6" aria-hidden="true" />}
                </button>
              </div>
            </div>
          </div>

          {/* Phone / tablet menu: the same groups as hairline lists. */}
          {mobileMenuOpen && (
            <div
              id="mobile-menu"
              /* Phones: it ends above the bottom bar (the site's, or the map's own). */
              className="xl:hidden relative z-50 -mx-3 max-h-[calc(100dvh-var(--header-height)-3.5rem-env(safe-area-inset-bottom))] overflow-y-auto border-t border-line bg-paper-raised sm:-mx-6 md:max-h-[calc(100dvh-var(--header-height))] lg:-mx-8"
            >
              <div className="px-4 py-3">
                <Link href="/map" className="btn-primary w-full min-h-[44px]" onClick={() => setMobileMenuOpen(false)}>
                  {t('nav.open_map')}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>

              {NAV_GROUPS.map((group) => (
                <section key={group.labelKey} aria-labelledby={`mobile-nav-${group.labelKey}`}>
                  <h2 id={`mobile-nav-${group.labelKey}`} className="font-sans eyebrow px-4 pt-4 pb-2">
                    {t(`nav.${group.labelKey}`)}
                  </h2>
                  <ul className="divide-y divide-line border-y border-line">
                    {group.items.map((item) => (
                      <li key={item.href}>
                        {mobileLeaf(item)}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}

              <div className="mt-4 px-4 py-3 border-t border-line flex items-center justify-between gap-4">
                <LanguageSwitcher variant="light" />
                {!fullViewport && <ThemeToggle variant="light" />}
              </div>

              {hasRealSession && user ? (
                <div className="border-t border-line px-4 py-4">
                  <p className="text-sm font-medium text-ink">{user.full_name || t('auth.user')}</p>
                  <p className="text-xs text-ink-muted mb-3">{user.email}</p>
                  <Link
                    href="/settings"
                    className="mb-2 flex min-h-[44px] items-center gap-2 rounded px-3 text-sm text-ink hover:bg-paper-sunken"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Settings className="h-4 w-4" aria-hidden="true" />
                    {t('auth.settings')}
                  </Link>
                  <button
                    onClick={handleLogout}
                    className="flex items-center gap-2 w-full min-h-[44px] px-3 py-2 text-sm text-white bg-red-700 hover:bg-red-800 rounded"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    {t('auth.logout_account')}
                  </button>
                </div>
              ) : (
                <div className="border-t border-line px-4 py-4">
                  <Link
                    href="/login"
                    rel="nofollow"
                    className={`flex min-h-[44px] w-full items-center justify-center rounded-md px-4 text-sm ${loginButton}`}
                    onClick={(event) => {
                      setMobileMenuOpen(false)
                      goToLogin(event)
                    }}
                  >
                    {t('auth.login')}
                  </Link>
                </div>
              )}
            </div>
          )}
        </nav>
      </header>

      {/* Outside the header: its backdrop blur would trap a fixed child. */}
      {hasTabBar && (
        <MobileTabBar
          current={current}
          menuOpen={mobileMenuOpen}
          onToggleMenu={() => {
            setUserMenuOpen(false)
            setMobileMenuOpen((open) => !open)
          }}
        />
      )}
    </>
  )
}
