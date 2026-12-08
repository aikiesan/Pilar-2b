/**
 * The 1200×630 image a shared municipality link shows (Open Graph, X/Twitter):
 * the name, the state and CP2b N4 methane, labelled as methane, with the
 * municipality's map at the right (lib/shareImageMap). Outside the CP2b scope it
 * says "sem dado CP2b" and gives no number; without the map it is text only.
 *
 * When the API is down it throws, so no image without figures is cached in
 * place of a good one. The page links it as `?v=<mark>` (lib/shareImage): a URL
 * whose mark matches the image is cached for a year, any other for five minutes.
 */
import { ImageResponse } from 'next/og'
import { notFound } from 'next/navigation'
import { getFormatter, getTranslations } from 'next-intl/server'
import { getState, ufOf } from '@/data/brazilStates'
import { isLocale } from '@/config/i18n'
import { loadProfileData } from '@/lib/profileData'
import { shareImageCacheControl, shareImageMark } from '@/lib/shareImage'
import { shareMapShapes } from '@/lib/shareImageMap'
import { isPublicMapMunicipality } from '@/lib/mapScope'
import { findMunicipality } from '@/lib/municipalityDirectory'
import { loadMunicipalityProfile, profileIsMissing } from '@/lib/municipalityProfile'
import { isIbgeCode } from '@/lib/municipalitySlug'

// Dynamic: the response depends on ?v= (its cache header), and a static route
// that reads request.url fails in a production build. The API reads under it
// stay cached (serverGetJson revalidates hourly), so a render costs no extra calls.
export const dynamic = 'force-dynamic'

const SIZE = { width: 1200, height: 630 }
// The site's paper, ink and brand greens (src/styles/palette.js, globals.css):
// white, Azul Petróleo, Verde Escuro.
const PAPER = '#FFFFFF'
const INK = '#1E3E4C'
const MUTED = '#54666E'
const TERRA = '#00573A'
const TERRA_DARK = '#1E3E4C'

export async function GET(request: Request, { params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params
  if (!isLocale(locale)) notFound()

  const entry = await findMunicipality(slug)
  if (entry === null) notFound()
  if (entry === undefined) {
    if (!isIbgeCode(slug)) throw new Error('municipality list unavailable')
    if (!isPublicMapMunicipality(slug)) notFound()
  }
  const ibge = entry?.ibge ?? slug
  const [profile, data] = await Promise.all([
    loadMunicipalityProfile(ibge, entry?.name),
    // The map is a bonus: a failure here leaves the text-only image.
    loadProfileData(ibge).catch(() => null),
  ])
  if (!profile) {
    // A 404 only when the API says so; an outage stays an error, never cached.
    if (await profileIsMissing(ibge)) notFound()
    throw new Error(`municipality ${ibge} unavailable`)
  }
  const map = shareMapShapes(data?.place.map)

  const t = await getTranslations({ locale, namespace: 'municipality_profile.og' })
  const format = await getFormatter({ locale })
  const state = getState(ufOf(profile.ibge))
  const name = profile.name
  // Beside the map the text column is narrower, so the type steps down.
  const nameSize = map ? (name.length > 18 ? 50 : 66) : name.length > 24 ? 60 : 76
  const figureSize = map ? 88 : 112

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          background: PAPER,
          color: INK,
        }}
      >
        <div style={{ width: 16, height: '100%', background: TERRA, display: 'flex' }} />
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, padding: '56px 72px 48px 64px' }}>
          <div style={{ display: 'flex', fontSize: 26, letterSpacing: 4, color: TERRA, fontWeight: 700 }}>PILAR-2b</div>
          <div style={{ display: 'flex', marginTop: 28, fontSize: nameSize, fontWeight: 700, lineHeight: 1.05 }}>{name}</div>
          <div style={{ display: 'flex', marginTop: 10, fontSize: 30, color: MUTED }}>
            {state ? `${state.nome} (${state.sigla})` : profile.ibge}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', marginTop: 'auto' }}>
            {profile.n4 === null ? (
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', fontSize: 64, fontWeight: 700, color: TERRA_DARK }}>{t('no_data')}</div>
                <div style={{ display: 'flex', marginTop: 8, fontSize: 28, color: MUTED }}>{t('no_data_body')}</div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', fontSize: 30, color: MUTED }}>{t('label')}</div>
                <div style={{ display: 'flex', fontSize: figureSize, fontWeight: 700, color: TERRA_DARK, lineHeight: 1.1 }}>
                  {format.number(profile.n4, { notation: 'compact', compactDisplay: 'long', maximumFractionDigits: 1 })}
                </div>
                <div style={{ display: 'flex', fontSize: 28, color: INK }}>{t('unit')}</div>
              </div>
            )}
          </div>
          <div style={{ display: 'flex', marginTop: 28, fontSize: 22, color: MUTED }}>cp2b.unicamp.br/pilar2b</div>
        </div>
        {map && (
          <div style={{ display: 'flex', width: 520, alignItems: 'center', justifyContent: 'center', paddingRight: 40 }}>
            <svg width={480} height={354} viewBox={map.viewBox}>
              {map.paths.map((p, i) => (
                <path key={i} d={p.d} fill={p.fill} stroke={p.stroke} strokeWidth={p.strokeWidth} strokeLinejoin="round" />
              ))}
            </svg>
          </div>
        )}
      </div>
    ),
    {
      ...SIZE,
      headers: {
        // Only the full image (with its map) is kept for a year: without /profile,
        // or with no outline yet, the map could appear later under the same mark.
        'Cache-Control': shareImageCacheControl(
          map === null ? null : new URL(request.url).searchParams.get('v'),
          shareImageMark(profile),
        ),
        // The card is for link previews (WhatsApp, LinkedIn, Open Graph), which
        // ignore this header; search engines listed it as a page of its own.
        'X-Robots-Tag': 'noindex, noarchive',
      },
    },
  )
}
