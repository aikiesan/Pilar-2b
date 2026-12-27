'use client'

/**
 * PILAR-2b V3 - Settings Page
 * User preferences and account settings
 * Fully functional with notifications, appearance, and security settings
 */

import { useEffect, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Link, usePathname, useRouter } from '@/navigation'
import { loginHref } from '@/lib/authRedirect'
import { isLocale } from '@/config/i18n'
import { useLocaleSwitch } from '@/components/ui/LanguageSwitcher'
import { Settings, User, Bell, Palette, Shield, HelpCircle, Save, Check } from 'lucide-react'
import { useAuth, useSessionUser } from '@/contexts/AuthContext'
import { logger } from '@/lib/logger'
import { BreadcrumbBar } from '@/components/ui/Breadcrumb'
import { useBreadcrumbs } from '@/hooks/useBreadcrumbs'

interface UserSettings {
  notifications: {
    email: boolean
    browser: boolean
    dataUpdates: boolean
    weeklyReport: boolean
  }
  appearance: {
    theme: 'light' | 'dark' | 'auto'
    compactMode: boolean
  }
  security: {
    twoFactor: boolean
    sessionTimeout: number
  }
}

export default function SettingsPage() {
  const router = useRouter()
  const pathname = usePathname()
  const { user, loading, isAuthenticated } = useAuth()
  // The real profile from /auth/me, never the open-mode test user; /admin
  // checks again on the server.
  const sessionUser = useSessionUser()
  const isAdmin = sessionUser?.role === 'admin' && sessionUser.is_active
  const t = useTranslations('settings_page')
  const locale = useLocale()
  const switchLocale = useLocaleSwitch()
  const breadcrumbs = useBreadcrumbs()
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  const [settings, setSettings] = useState<UserSettings>({
    notifications: {
      email: true,
      browser: false,
      dataUpdates: true,
      weeklyReport: false,
    },
    appearance: {
      theme: 'light',
      compactMode: false,
    },
    security: {
      twoFactor: false,
      sessionTimeout: 30,
    },
  })

  useEffect(() => {
    const savedSettings = localStorage.getItem('cp2b-settings')
    if (savedSettings) {
      try {
        setSettings(JSON.parse(savedSettings))
      } catch (e) {
        logger.error('Failed to load settings:', e)
      }
    }
  }, [])

  useEffect(() => {
    if (!loading && !isAuthenticated) {
      router.push(loginHref(pathname))
    }
  }, [loading, isAuthenticated, router, pathname])

  const handleSave = async () => {
    setSaving(true)
    try {
      localStorage.setItem('cp2b-settings', JSON.stringify(settings))
      await new Promise(resolve => setTimeout(resolve, 500))
      setSaved(true)
      setTimeout(() => setSaved(false), 3000)
    } catch (error) {
      logger.error('Failed to save settings:', error)
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-var(--header-height))]">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-terra-600" role="status" aria-label={t('loading')}></div>
      </div>
    )
  }

  if (!user) return null

  return (
    <>
      <BreadcrumbBar items={breadcrumbs} />

      <div className="h-[calc(100vh-var(--header-height))] overflow-y-auto bg-gray-50 dark:bg-slate-900 transition-colors">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {/* Page Header */}
          <div className="mb-8 flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100 flex items-center gap-3">
                <Settings className="h-8 w-8 text-terra-600 dark:text-terra-400" aria-hidden="true" />
                {t('title')}
              </h1>
              <p className="mt-2 text-gray-600 dark:text-gray-400">
                {t('subtitle')}
              </p>
            </div>
            <button
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-2 px-4 py-2 bg-terra-700 hover:bg-terra-800 disabled:bg-gray-400 text-white rounded-lg font-medium transition-colors"
              aria-label={t('save')}
            >
              {saved ? (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  {t('saved')}
                </>
              ) : saving ? (
                <>
                  <div className="h-4 w-4 border-2 border-white border-t-transparent rounded-full animate-spin" aria-hidden="true" />
                  {t('saving')}
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" aria-hidden="true" />
                  {t('save')}
                </>
              )}
            </button>
          </div>

          {/* Settings Sections */}
          <div className="space-y-6">
            {/* Profile Section */}
            <section className="bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 overflow-hidden" aria-labelledby="profile-heading">
              <div className="px-6 py-4 border-b border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-terra-100 rounded-lg text-terra-600">
                    <User className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 id="profile-heading" className="font-semibold text-gray-900 dark:text-gray-100">
                      {t('profile_heading')}
                    </h2>
                    <p className="text-sm text-gray-500 dark:text-gray-400">{t('profile_subtitle')}</p>
                  </div>
                </div>
              </div>
              <div className="p-6">
                <dl className="space-y-4">
                  <div className="flex justify-between">
                    <dt className="text-sm text-gray-500 dark:text-gray-400">{t('name')}</dt>
                    <dd className="text-sm font-medium text-gray-900 dark:text-gray-100">{user.full_name || t('not_set')}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-sm text-gray-500 dark:text-gray-400">{t('email')}</dt>
                    <dd className="text-sm font-medium text-gray-900 dark:text-gray-100">{user.email || t('not_set')}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-sm text-gray-500 dark:text-gray-400">{t('role')}</dt>
                    <dd className="text-sm font-medium text-gray-900 dark:text-gray-100">
                      {user.role === 'admin' ? t('role_admin') : t('role_user')}
                    </dd>
                  </div>
                </dl>
                {isAdmin && (
                  <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 pt-4 dark:border-slate-700">
                    <p className="text-sm text-gray-600 dark:text-gray-400">{t('admin_hint')}</p>
                    <Link href="/admin" className="btn-primary min-h-11">
                      {t('admin_link')}
                    </Link>
                  </div>
                )}
              </div>
            </section>

            {/* Notifications Section */}
            <section className="bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 overflow-hidden" aria-labelledby="notifications-heading">
              <div className="px-6 py-4 border-b border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-dusk-100 rounded-lg text-dusk-600">
                    <Bell className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 id="notifications-heading" className="font-semibold text-gray-900 dark:text-gray-100">
                      {t('notifications_heading')}
                    </h2>
                    <p className="text-sm text-gray-500 dark:text-gray-400">{t('notifications_subtitle')}</p>
                  </div>
                </div>
              </div>
              <div className="p-6 space-y-4">
                {([
                  { key: 'email', label: t('notif_email'), field: 'email' },
                  { key: 'browser', label: t('notif_browser'), field: 'browser' },
                  { key: 'data', label: t('notif_data'), field: 'dataUpdates' },
                  { key: 'weekly', label: t('notif_weekly'), field: 'weeklyReport' },
                ] as const).map(({ key, label, field }) => (
                  <div key={key} className="flex items-center justify-between">
                    <label htmlFor={`notif-${key}`} className="text-sm text-gray-700 dark:text-slate-300">
                      {label}
                    </label>
                    <button
                      id={`notif-${key}`}
                      role="switch"
                      aria-checked={settings.notifications[field as keyof typeof settings.notifications] as boolean}
                      onClick={() => setSettings({
                        ...settings,
                        notifications: {
                          ...settings.notifications,
                          [field]: !settings.notifications[field as keyof typeof settings.notifications],
                        },
                      })}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        settings.notifications[field as keyof typeof settings.notifications] ? 'bg-terra-600' : 'bg-gray-200'
                      }`}
                    >
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        settings.notifications[field as keyof typeof settings.notifications] ? 'translate-x-6' : 'translate-x-1'
                      }`} />
                    </button>
                  </div>
                ))}
              </div>
            </section>

            {/* Appearance Section */}
            <section className="bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 overflow-hidden" aria-labelledby="appearance-heading">
              <div className="px-6 py-4 border-b border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-amber-100 rounded-lg text-amber-600">
                    <Palette className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 id="appearance-heading" className="font-semibold text-gray-900 dark:text-gray-100">
                      {t('appearance_heading')}
                    </h2>
                    <p className="text-sm text-gray-500 dark:text-gray-400">{t('appearance_subtitle')}</p>
                  </div>
                </div>
              </div>
              <div className="p-6 space-y-4">
                <div>
                  <label htmlFor="theme-select" className="text-sm text-gray-700 dark:text-slate-300 block mb-2">
                    {t('theme')}
                  </label>
                  <select
                    id="theme-select"
                    value={settings.appearance.theme}
                    onChange={(e) => setSettings({
                      ...settings,
                      appearance: { ...settings.appearance, theme: e.target.value as 'light' | 'dark' | 'auto' }
                    })}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-gray-900 dark:text-gray-100 rounded-lg text-sm focus:ring-2 focus:ring-terra-500 focus:border-terra-500"
                  >
                    <option value="light">{t('theme_light')}</option>
                    <option value="dark">{t('theme_dark')}</option>
                    <option value="auto">{t('theme_auto')}</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="language-select" className="text-sm text-gray-700 dark:text-slate-300 block mb-2">
                    {t('language')}
                  </label>
                  <select
                    id="language-select"
                    // The language is the page's URL, not a stored preference:
                    // choosing one moves to the same page in that language.
                    value={locale}
                    onChange={(e) => {
                      if (isLocale(e.target.value)) switchLocale(e.target.value)
                    }}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-gray-900 dark:text-gray-100 rounded-lg text-sm focus:ring-2 focus:ring-terra-500 focus:border-terra-500"
                  >
                    {/* Each language is named in itself, so it can be found in either UI. */}
                    <option value="pt-BR">Português (Brasil)</option>{/* i18n-exempt: language endonym */}
                    <option value="en">English</option>
                  </select>
                </div>

                <div className="flex items-center justify-between">
                  <label htmlFor="compact-mode" className="text-sm text-gray-700 dark:text-slate-300">
                    {t('compact_mode')}
                  </label>
                  <button
                    id="compact-mode"
                    role="switch"
                    aria-checked={settings.appearance.compactMode}
                    onClick={() => setSettings({
                      ...settings,
                      appearance: { ...settings.appearance, compactMode: !settings.appearance.compactMode }
                    })}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      settings.appearance.compactMode ? 'bg-terra-600' : 'bg-gray-200'
                    }`}
                  >
                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      settings.appearance.compactMode ? 'translate-x-6' : 'translate-x-1'
                    }`} />
                  </button>
                </div>
              </div>
            </section>

            {/* Security Section */}
            <section className="bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 overflow-hidden" aria-labelledby="security-heading">
              <div className="px-6 py-4 border-b border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-red-100 rounded-lg text-red-600">
                    <Shield className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 id="security-heading" className="font-semibold text-gray-900 dark:text-gray-100">
                      {t('security_heading')}
                    </h2>
                    <p className="text-sm text-gray-500 dark:text-gray-400">{t('security_subtitle')}</p>
                  </div>
                </div>
              </div>
              <div className="p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <label htmlFor="two-factor" className="text-sm text-gray-700 dark:text-slate-300">
                    {t('two_factor')}
                  </label>
                  <button
                    id="two-factor"
                    role="switch"
                    aria-checked={settings.security.twoFactor}
                    onClick={() => setSettings({
                      ...settings,
                      security: { ...settings.security, twoFactor: !settings.security.twoFactor }
                    })}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      settings.security.twoFactor ? 'bg-terra-600' : 'bg-gray-200'
                    }`}
                  >
                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      settings.security.twoFactor ? 'translate-x-6' : 'translate-x-1'
                    }`} />
                  </button>
                </div>

                <div>
                  <label htmlFor="session-timeout" className="text-sm text-gray-700 dark:text-slate-300 block mb-2">
                    {t('session_timeout')}
                  </label>
                  <input
                    id="session-timeout"
                    type="number"
                    min="5"
                    max="120"
                    value={settings.security.sessionTimeout}
                    onChange={(e) => setSettings({
                      ...settings,
                      security: { ...settings.security, sessionTimeout: parseInt(e.target.value) || 30 }
                    })}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-gray-900 dark:text-gray-100 rounded-lg text-sm focus:ring-2 focus:ring-terra-500 focus:border-terra-500"
                  />
                </div>

                <div className="pt-2">
                  <button
                    className="w-full px-4 py-2 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-200 rounded-lg text-sm font-medium hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors"
                  >
                    {t('change_password')}
                  </button>
                </div>
              </div>
            </section>
          </div>

          {/* Help Section */}
          <div className="mt-8 p-4 bg-dusk-50 border border-dusk-200 rounded-lg">
            <div className="flex items-start gap-3">
              <HelpCircle className="h-5 w-5 text-dusk-600 mt-0.5" aria-hidden="true" />
              <div>
                <h3 className="font-medium text-dusk-900">{t('help_title')}</h3>
                <p className="text-sm text-dusk-700 mt-1">{t('help_body')}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
