/**
 * /data — the data catalogue: every residue, grouped by sector, each linking
 * to its product page. Server-rendered from src/data/residueFactors.ts.
 */
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { isLocale } from '@/config/i18n';
import { localeAlternates } from '@/lib/pageMetadata';
import { ArrowRight } from 'lucide-react';
import { Link } from '@/navigation';
import ResidueTable from '@/components/data/ResidueTable';
import { CATALOG_SECTORS, SECTOR_SWATCH, residuesInSector } from '@/data/residueCatalog';
import { METHOD_PAGES_ENABLED } from '@/lib/featureFlags';
import { HeaderLeaves } from '@/components/ui/ArcOrnament'

// Static, kept for an hour: the locale comes from the route, not the headers.
export const revalidate = 3600

type Params = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: 'data_catalog' });
  return {
    title: `${t('catalog.title')} · PILAR-2b`,
    description: METHOD_PAGES_ENABLED ? t('catalog.lede') : t('held.catalog_lede'),
    alternates: localeAlternates(locale, '/data'),
  };
}

export default async function DataCatalogPage({ params }: Params) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'data_catalog' });
  const sectors = CATALOG_SECTORS.filter((s) => residuesInSector(s).length > 0);

  return (
    <div className="bg-paper">
      <header className="relative overflow-hidden border-b border-line">
        <HeaderLeaves />
        <div className="relative mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          <p className="eyebrow">{t('catalog.eyebrow')}</p>
          <h1 className="mt-3 text-4xl text-ink sm:text-5xl">{t('catalog.title')}</h1>
          <p className="mt-4 max-w-2xl text-ink-muted">{METHOD_PAGES_ENABLED ? t('catalog.lede') : t('held.catalog_lede')}</p>
          <nav aria-label={t('catalog.sectors_nav')} className="mt-8 flex flex-wrap gap-2">
            {sectors.map((s) => (
              <a
                key={s}
                href={`#${s}`}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-line bg-paper-raised px-3 text-sm text-ink hover:border-line-strong"
              >
                <span aria-hidden="true" className="h-2.5 w-2.5" style={{ background: SECTOR_SWATCH[s] }} />
                {t(`sectors.${s}`)}
              </a>
            ))}
            <Link
              href="/data/legend"
              className="inline-flex min-h-[40px] items-center gap-2 px-3 text-sm font-medium text-terra-700 underline-offset-2 hover:underline dark:text-terra-300"
            >
              {t('catalog.legend_cta')}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </nav>
        </div>
      </header>

      <div className="mx-auto max-w-7xl space-y-14 px-4 py-12 sm:px-6 lg:px-8">
        {sectors.map((s) => (
          <section key={s} id={s} aria-labelledby={`sector-${s}`} className="scroll-mt-24">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id={`sector-${s}`} className="flex items-center gap-3 text-3xl text-ink">
                <span aria-hidden="true" className="h-3 w-3" style={{ background: SECTOR_SWATCH[s] }} />
                {t(`sectors.${s}`)}
              </h2>
              <p className="flex items-baseline gap-4 text-sm text-ink-muted">
                {t('catalog.residue_count', { count: residuesInSector(s).length })}
                <Link
                  href={`/data/${s}`}
                  className="inline-flex min-h-[40px] items-center gap-1 font-medium text-terra-700 underline-offset-2 hover:underline dark:text-terra-300"
                >
                  {t('catalog.see_sector')}
                  <span className="sr-only">: {t(`sectors.${s}`)}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </p>
            </div>
            <div className="mt-4">
              <ResidueTable sector={s} />
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
