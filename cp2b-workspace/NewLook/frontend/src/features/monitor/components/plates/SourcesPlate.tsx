'use client'

/**
 * Plate 3: what each source publishes for each crop in this release (from
 * /coverage), as a ledger with hairline rows. A gap is a hatched cell with its
 * reason, never an empty one. Beside it, in the margin, "Verify it yourself":
 * the fidelity check, the release files, the API and OGC addresses and the
 * checks below. Nothing is shown as done that is not.
 */
import { useTranslations } from 'next-intl'
import { withBasePath } from '@/lib/basePath'
import type { CoverageResponse, Crop, Release, SourceKey } from '../../api/types'
import { useCoverage } from '../../api/queries'
import { cropKey } from '../../lib/keys'
import StateNote from '../StateNote'
import { useMonitorFormat } from '../useMonitorFormat'
import Plate, { Provenance } from './Plate'

const COLUMNS: SourceKey[] = ['mapbiomas_area', 'pam_planted', 'pam_harvested', 'pam_production', 'residue']
const HATCH = 'bg-[repeating-linear-gradient(135deg,#E6EAEC_0_6px,#E1E7EA_6px_12px)]'

export function cellFor(coverage: CoverageResponse, crop: string, key: SourceKey) {
  return coverage.cells.find(c => c.crop === crop && c.source_key === key)
}

export default function SourcesPlate({ release, crops, current }: { release: number; crops: Crop[]; current: Release }) {
  const t = useTranslations('monitor')
  const f = useMonitorFormat()
  const coverage = useCoverage(release)
  const fidelity = current.fidelity
  const files = current.files

  return (
    <Plate
      id='monitor-plate-3'
      number={3}
      numberLabel={t('plates.label')}
      title={t('plates.sources.title')}
      caption={t('plates.sources.caption')}
      margin={
        <div className='flex flex-col gap-2 border-t-2 border-ink pt-3'>
          <h3 className='text-[1.0625rem] font-bold'>{t('plates.sources.verify')}</h3>
          <Provenance
            rows={[
              [
                t('plates.sources.fidelity'),
                fidelity
                  ? t('plates.sources.fidelity_result', {
                      compared: f.count(fidelity.compared),
                      mismatches: f.count(fidelity.mismatches),
                      max: String(fidelity.max_rel_diff),
                    })
                  : t('plates.sources.fidelity_pending'),
              ],
              [
                t('plates.sources.files'),
                files.length ? (
                  <span className='flex flex-wrap gap-x-3'>
                    {files.map(file => (
                      <a key={file.kind} href={file.url} className='text-terra-600 underline underline-offset-2 dark:text-terra-300 focus-ring'>
                        {file.kind.toUpperCase()}
                      </a>
                    ))}
                  </span>
                ) : (
                  t('plates.sources.files_pending')
                ),
              ],
              [t('plates.sources.api'), <code key='api' className='font-sans'>{withBasePath('/api/v1/monitor')}</code>],
              [t('plates.sources.ogc'), <code key='ogc' className='font-sans'>{withBasePath('/api/v1/ogc')}</code>],
            ]}
          />
          <a href='#monitor-colophon' className='text-sm text-terra-600 underline underline-offset-2 dark:text-terra-300 focus-ring'>
            {t('plates.sources.checks_link')}
          </a>
        </div>
      }
    >
      {coverage.data ? (
        <div tabIndex={0} className='overflow-x-auto focus-ring'>
          <table className='w-full min-w-[640px] border-collapse text-sm'>
            <caption className='pt-2 text-left text-[0.8125rem] text-ink-muted [caption-side:bottom]'>
              {t('plates.sources.table_caption', { release: coverage.data.release_label })}
            </caption>
            <thead>
              <tr>
                <th scope='col' className='sticky left-0 border-b border-line-strong bg-paper px-3 py-2 text-left font-normal text-ink-muted'>
                  {t('controls.crop')}
                </th>
                {COLUMNS.map(key => (
                  <th key={key} scope='col' className='border-b border-line-strong px-3 py-2 text-left font-normal text-ink-muted'>
                    {t(`plates.sources.columns.${key}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {crops.map(crop => (
                <tr key={crop.code}>
                  <th scope='row' className='sticky left-0 border-b border-line bg-paper px-3 py-2 text-left font-bold'>
                    {t.has(`crops.${cropKey(crop.code)}`) ? t(`crops.${cropKey(crop.code)}`) : crop.code}
                  </th>
                  {COLUMNS.map(key => {
                    const cell = cellFor(coverage.data, crop.code, key)
                    if (cell?.available && cell.years) {
                      return (
                        <td key={key} className='border-b border-line px-3 py-2'>
                          {t('plates.sources.years', { from: cell.years[0], to: cell.years[1] })}
                          {cell.modelled && cell.note_key !== 'modelled_obs_area_x_yield' && (
                            <span className='text-ink-muted'> {t('plates.sources.modelled')}</span>
                          )}
                          {cell.note_key && <span className='block text-[0.8125rem] text-ink-muted'>{t(`plates.sources.notes.${cell.note_key}`)}</span>}
                        </td>
                      )
                    }
                    return (
                      <td key={key} className={`border-b border-line px-3 py-2 text-ink ${HATCH}`}>
                        {cell?.note_key ? t(`plates.sources.notes.${cell.note_key}`) : t('plates.sources.no_entry')}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <StateNote error={coverage.error} loading={coverage.isLoading} onRetry={() => coverage.refetch()} />
      )}
    </Plate>
  )
}
