'use client'

/**
 * The colophon at the foot of the page, on the sunken band: what bbp checked
 * before it published this release (/checks), the release's identity, and how
 * to cite the page. Counts and names are the API's; status is a word, never a
 * colour alone.
 */
import { useTranslations } from 'next-intl'
import { useChecks } from '../../api/queries'
import StateNote from '../StateNote'
import { useMonitorFormat } from '../useMonitorFormat'
import Plate, { Provenance } from './Plate'

export default function ChecksColophon({ release }: { release: number }) {
  const t = useTranslations('monitor.plates')
  const f = useMonitorFormat()
  const checks = useChecks(release)
  const c = checks.data
  return (
    <div id='monitor-colophon' className='border-t border-line bg-paper-sunken'>
      <div className='mx-auto max-w-[1200px] px-4 lg:px-8'>
        <Plate
          id='monitor-plate-5'
          number={5}
          numberLabel={t('colophon.label')}
          title={t('colophon.title')}
          caption={t('colophon.caption')}
          margin={
            c && (
              <Provenance
                rows={[
                  [t('colophon.release'), c.release_label],
                  [t('colophon.loaded'), f.date(c.release.loaded_at, { day: 'numeric', month: 'long', year: 'numeric' })],
                  [t('colophon.commit'), c.release.git_commit],
                  [t('colophon.years'), t('colophon.years_value', { from: c.release.years[0], to: c.release.years[1] })],
                  [t('colophon.inputs'), t('colophon.inputs_value', { n: c.release.inputs.length })],
                ]}
              />
            )
          }
        >
          {c ? (
            <>
              <div tabIndex={0} className='overflow-x-auto focus-ring'>
                <table className='w-full min-w-[480px] border-collapse text-[0.8125rem]'>
                  <thead>
                    <tr className='text-ink-muted'>
                      <th scope='col' className='border-b border-line-strong px-3 py-2 text-left font-normal'>{t('colophon.group')}</th>
                      <th scope='col' className='border-b border-line-strong px-3 py-2 text-left font-normal'>{t('colophon.stage')}</th>
                      <th scope='col' className='border-b border-line-strong px-3 py-2 text-right font-normal'>{t('colophon.passed')}</th>
                      <th scope='col' className='border-b border-line-strong px-3 py-2 text-right font-normal'>{t('colophon.warnings')}</th>
                      <th scope='col' className='border-b border-line-strong px-3 py-2 text-right font-normal'>{t('colophon.errors')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {c.stages.map(s => (
                      <tr key={s.stage}>
                        <td className='border-b border-line px-3 py-2'>{s.group}</td>
                        <td className='border-b border-line px-3 py-2'>{s.stage}</td>
                        <td className='border-b border-line px-3 py-2 text-right'>{f.count(s.pass)}</td>
                        <td className='border-b border-line px-3 py-2 text-right'>{f.count(s.warn)}</td>
                        <td className='border-b border-line px-3 py-2 text-right'>{f.count(s.error)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <h3 className='text-[1.0625rem] font-bold'>{t('colophon.findings')}</h3>
              {c.findings.length ? (
                <ul className='m-0 pl-5 text-sm'>
                  {c.findings.map(finding => (
                    <li key={`${finding.stage}:${finding.name}`}>
                      {t(`colophon.severity.${finding.severity}`, { stage: finding.stage, name: finding.name })}
                      {finding.detail ? `: ${finding.detail}` : ''}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className='text-sm text-ink-muted'>{t('colophon.no_findings')}</p>
              )}
              <p className='border-t border-line pt-4 text-[0.8125rem] text-ink-muted'>
                {t('colophon.cite', { release: c.release_id })}
              </p>
            </>
          ) : (
            <StateNote error={checks.error} loading={checks.isLoading} onRetry={() => checks.refetch()} />
          )}
        </Plate>
      </div>
    </div>
  )
}
