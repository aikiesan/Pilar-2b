'use client';

/**
 * A source as the panel's small note writes it: its title, who publishes it
 * and its date, then the button to it (Cite). All of it is the registry's; a
 * field the registry does not have is left out, never guessed.
 */
import { useFormatter } from 'next-intl';
import Cite from '@/components/mandate/Cite';
import { useDescribeSource } from '@/hooks/useDataSources';
import { sourceDateLabel, type DataSource } from '@/lib/dataSources';

export default function SourceNote({ sources }: { sources: readonly DataSource[] }) {
  const describe = useDescribeSource();
  const format = useFormatter();
  return (
    <>
      {sources.map((s) => (
        <div key={s.key} className="text-ink-muted">
          <p>{[s.title, s.publisher, s.date && sourceDateLabel(s.date, format)].filter(Boolean).join('. ')}</p>
          <Cite sources={[s]} describe={describe} className="!ml-0 mt-1" />
        </div>
      ))}
    </>
  );
}
