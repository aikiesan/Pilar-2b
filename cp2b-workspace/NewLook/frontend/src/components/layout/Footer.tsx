'use client'

import { useState } from 'react'
import Image from 'next/image'
import { Link } from '@/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { ArrowUp, Mail, CheckCircle2, AlertCircle } from 'lucide-react'
import { validateEmail, type ValidationError } from '@/lib/validation'
import { useValidationMessage } from '@/hooks/useValidationMessage'
import { isLocale } from '@/config/i18n'
import { openConsentPreferences } from '@/lib/consent'
import { subscribeToNewsletter } from '@/services/newsletterApi'
import { CP2B_SITE, SOCIAL_LINKS } from '@/config/contact'
import { FOOTER_LINKS } from './siteNav'
import NavLink from './NavLink'
import { withBasePath } from '@/lib/basePath'
import MetaninhoAmigo from '@/components/mascot/MetaninhoAmigo'

// Social icons removed from lucide-react v1.x — inline SVGs
function InstagramIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
         strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
    </svg>
  )
}

function LinkedinIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
      <rect x="2" y="9" width="4" height="12" />
      <circle cx="4" cy="4" r="2" />
    </svg>
  )
}

function YoutubeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M22.54 6.42a2.78 2.78 0 0 0-1.95-1.96C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 1.96A29 29 0 0 0 1 12a29 29 0 0 0 .46 5.58A2.78 2.78 0 0 0 3.4 19.54C5.12 20 12 20 12 20s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-1.96A29 29 0 0 0 23 12a29 29 0 0 0-.46-5.58z" />
      <polygon fill="white" points="9.75 15.02 15.5 12 9.75 8.98 9.75 15.02" />
    </svg>
  )
}

// WhatsApp icon — not available in lucide-react
function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  )
}

export default function Footer() {
  const t = useTranslations('landing')
  const tNav = useTranslations('common.nav')
  const tAuth = useTranslations('common.auth')
  const tNewsletter = useTranslations('newsletter')
  const locale = useLocale()
  const validationMessage = useValidationMessage()

  const [email, setEmail] = useState('')
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const [emailError, setEmailError] = useState<ValidationError | null>(null)
  // What the server answered when it did not subscribe the address.
  const [serverError, setServerError] = useState<string | null>(null)

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault()
    const problem = validateEmail(email)
    setEmailError(problem)
    setServerError(null)
    if (problem) {
      setStatus('error')
      return
    }
    setStatus('loading')
    const result = await subscribeToNewsletter(email.trim(), 'footer', isLocale(locale) ? locale : 'pt-BR')
    if (result !== 'subscribed') {
      setStatus('error')
      setServerError(tNewsletter(`errors.${result}`))
      return
    }
    setStatus('success')
    setEmail('')
    setTimeout(() => setStatus('idle'), 5000)
  }

  const socials = [
    {
      href: SOCIAL_LINKS.instagram,
      label: t('footer.instagram_label'),
      Icon: InstagramIcon,
      hover: 'hover:text-pink-400 hover:border-pink-400/40',
    },
    {
      href: SOCIAL_LINKS.linkedin,
      label: t('footer.linkedin_label'),
      Icon: LinkedinIcon,
      hover: 'hover:text-dusk-400 hover:border-dusk-400/40',
    },
    {
      href: SOCIAL_LINKS.youtube,
      label: t('footer.youtube_label'),
      Icon: YoutubeIcon,
      hover: 'hover:text-red-400 hover:border-red-400/40',
    },
    {
      href: SOCIAL_LINKS.whatsapp,
      label: t('footer.whatsapp_label'),
      Icon: WhatsAppIcon,
      hover: 'hover:text-cp2b-lima hover:border-cp2b-lima/40',
    },
  ] as const

  const quickLinks = [
    ...FOOTER_LINKS.map(({ href, labelKey }) => ({ href, label: tNav(labelKey) })),
    { href: '/login', label: tAuth('login') },
  ]

  return (
    <footer className="bg-cp2b-petroleo text-white" role="contentinfo">
      {/* Azul Petróleo band with Verde Limão accents (7.4:1), negative logo. */}

      {/* ── Section 1: Newsletter ─────────────────────────────────── */}
      <div className="border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="lg:max-w-sm">
              <div className="flex items-center gap-2 mb-1">
                <Mail className="w-4 h-4 text-cp2b-lima" aria-hidden="true" />
                <p className="text-xs font-bold uppercase tracking-widest text-cp2b-lima">
                  {t('footer.newsletter_heading')}
                </p>
              </div>
              <p className="text-sm text-gray-300 leading-relaxed">
                {t('footer.newsletter_desc')}
              </p>
            </div>

            <form
              onSubmit={handleSubscribe}
              className="flex flex-col sm:flex-row gap-3 lg:w-auto w-full"
              aria-label={t('footer.newsletter_heading')}
              noValidate
            >
              <div className="flex-1 min-w-0">
                <label htmlFor="footer-email" className="sr-only">
                  {t('footer.newsletter_email_placeholder')}
                </label>
                <input
                  id="footer-email"
                  type="email"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setStatus('idle'); setEmailError(null); setServerError(null) }}
                  placeholder={t('footer.newsletter_email_placeholder')}
                  className="w-full px-4 py-2.5 text-sm bg-white/5 border border-white/15 rounded text-white placeholder-white/60 focus:outline-none focus:ring-2 focus:ring-cp2b-lima focus:border-transparent transition-colors"
                  disabled={status === 'loading' || status === 'success'}
                  aria-describedby="footer-newsletter-status"
                  aria-invalid={emailError !== null}
                />
              </div>
              <button
                type="submit"
                disabled={status === 'loading' || status === 'success'}
                className="px-5 py-2.5 text-sm font-semibold bg-cp2b-lima hover:bg-terra-200 disabled:opacity-60 text-cp2b-petroleo rounded transition-colors focus:outline-none focus:ring-2 focus:ring-cp2b-lima focus:ring-offset-2 focus:ring-offset-cp2b-petroleo whitespace-nowrap"
              >
                {status === 'loading' ? '...' : t('footer.newsletter_submit')}
              </button>
            </form>
          </div>

          {/* Status feedback */}
          <div id="footer-newsletter-status" aria-live="polite" className="mt-3 min-h-[1.25rem]">
            {status === 'success' && (
              <p className="flex items-center gap-2 text-xs text-cp2b-lima">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                {t('footer.newsletter_success')}
              </p>
            )}
            {status === 'error' && (emailError || serverError) && (
              <p className="flex items-center gap-2 text-xs text-red-400">
                <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                {emailError ? validationMessage(emailError) : serverError}
              </p>
            )}
          </div>
          <p className="mt-1 text-xs text-gray-300">
            {t.rich('footer.newsletter_consent', {
              privacy: (chunks) => (
                <Link href="/privacy" className="underline underline-offset-2 hover:text-gray-200">
                  {chunks}
                </Link>
              ),
            })}
          </p>
        </div>
      </div>

      {/* ── Section 2: Three columns ──────────────────────────────── */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-10 lg:gap-16">

          {/* Col A — Branding */}
          <div className="space-y-4">
            <Image
              src={withBasePath('/images/cp2b-logo-negativo.svg')}
              alt="PILAR-2b"
              width={130}
              height={50}
              unoptimized
              style={{ height: 'auto' }}
            />

            <div className="space-y-2.5">
              <div>
                <p className="text-[10px] font-mono font-bold uppercase tracking-widest text-cp2b-lima">
                  PILAR
                </p>
                <p className="text-xs text-gray-300 leading-snug">
                  {t('footer.platform_acronym')}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-mono font-bold uppercase tracking-widest text-cp2b-lima">
                  2b
                </p>
                <p className="text-xs text-gray-300 leading-snug">
                  {t('footer.platform_2b')}
                </p>
              </div>
            </div>

            <div className="pt-1 space-y-0.5 border-t border-white/10">
              <p className="text-xs text-gray-300">{t('footer.institution')}</p>
              <p className="text-xs text-gray-300">{t('footer.fapesp_project')}</p>
            </div>
          </div>

          {/* Col B — Quick Links */}
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-gray-300 mb-4">
              {t('footer.quick_links')}
            </p>
            <nav aria-label={t('footer.quick_links')}>
              <ul className="space-y-2.5 list-none">
                {quickLinks.map((link) => (
                  <li key={link.href}>
                    <NavLink
                      href={link.href}
                      className="text-sm text-gray-300 hover:text-white transition-colors focus:outline-none focus:ring-2 focus:ring-white/40 rounded"
                    >
                      {link.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>
          </div>

          {/* Col C — Connect */}
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-gray-300 mb-4">
              {t('footer.connect')}
            </p>
            <div className="flex flex-wrap gap-3">
              {socials.map(({ href, label, Icon, hover }) => (
                <a
                  key={href}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={label}
                  className={`
                    flex items-center justify-center w-10 h-10 rounded-lg
                    text-gray-300 border border-white/10 bg-white/5
                    transition-all duration-150
                    focus:outline-none focus:ring-2 focus:ring-white/40
                    ${hover}
                  `}
                >
                  <Icon className="w-5 h-5" />
                </a>
              ))}
            </div>

            <div className="mt-6 space-y-1">
              <p className="text-xs text-gray-300">{t('footer.location')}</p>
              <a
                href={CP2B_SITE}
                className="text-xs text-gray-300 hover:text-gray-200 transition-colors focus:outline-none focus:ring-2 focus:ring-white/40 rounded"
              >
                cp2b.unicamp.br ↗
              </a>
            </div>

            {/* Metaninho sits in the corner, as on the CP2b site: click him and
                he gives a tip. */}
            <div className="mt-6 flex justify-end md:justify-start">
              <MetaninhoAmigo pose="tranquilo" size={96} onDark bubble="right" />
            </div>
          </div>
        </div>
      </div>

      {/* ── Section 3: Bottom bar ─────────────────────────────────── */}
      <div className="border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-gray-300">

            {/* Legal links */}
            <nav aria-label={t('footer.legal_links')}>
              <ul className="flex flex-wrap items-center justify-center gap-1 list-none">
                <li>
                  <Link
                    href="/privacy"
                    className="inline-flex min-h-6 items-center hover:text-gray-200 transition-colors focus:outline-none focus:ring-2 focus:ring-white/40 rounded px-1"
                  >
                    {t('footer.privacy')}
                  </Link>
                </li>
                <li aria-hidden="true" className="text-gray-600">|</li>
                <li>
                  <Link
                    href="/terms"
                    className="inline-flex min-h-6 items-center hover:text-gray-200 transition-colors focus:outline-none focus:ring-2 focus:ring-white/40 rounded px-1"
                  >
                    {t('footer.terms')}
                  </Link>
                </li>
                <li aria-hidden="true" className="text-gray-600">|</li>
                <li>
                  <Link
                    href="/accessibility"
                    className="inline-flex min-h-6 items-center hover:text-gray-200 transition-colors focus:outline-none focus:ring-2 focus:ring-white/40 rounded px-1"
                  >
                    {t('footer.accessibility')}
                  </Link>
                </li>
                <li aria-hidden="true" className="text-gray-600">|</li>
                <li>
                  <button
                    type="button"
                    onClick={openConsentPreferences}
                    className="inline-flex min-h-6 items-center hover:text-gray-200 transition-colors focus:outline-none focus:ring-2 focus:ring-white/40 rounded px-1"
                  >
                    {t('footer.cookie_preferences')}
                  </button>
                </li>
              </ul>
            </nav>

            {/* Copyright + back to top */}
            <div className="flex items-center gap-4">
              <span>{t('footer.copyright', { year: new Date().getFullYear() })}</span>
              <button
                type="button"
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                aria-label={t('footer.back_to_top')}
                className="flex min-h-6 items-center gap-1 hover:text-white transition-colors focus:outline-none focus:ring-2 focus:ring-white/40 rounded px-1"
              >
                <ArrowUp className="w-3 h-3" aria-hidden="true" />
                {t('footer.back_to_top')}
              </button>
            </div>

          </div>
        </div>
      </div>

    </footer>
  )
}
