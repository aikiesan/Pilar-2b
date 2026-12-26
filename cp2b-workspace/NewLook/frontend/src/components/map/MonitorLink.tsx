'use client';

/** To the Monitor's own page (its table, both series and downloads), on the view the map has. */
import { useTranslations } from 'next-intl';
import { Link } from '@/navigation';
import { PANEL_LINK } from './PotentialPanel';

export default function MonitorLink({ href }: { href: string }) {
  const t = useTranslations('Map.panel');
  return <Link href={href} className={`${PANEL_LINK} block`}>{t('open_monitor')}</Link>;
}
