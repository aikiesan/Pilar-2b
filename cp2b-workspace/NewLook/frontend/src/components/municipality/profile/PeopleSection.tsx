/**
 * "Quem vive" (spec 3.3, mock section "pessoas"): the age pyramid, the census
 * line, town and countryside, and GDP per head. A card whose figures were not
 * served is left out; the chapter itself is left out by the page when the
 * profile has no people section.
 */
import type { ProfilePeople } from '@/lib/profileData'
import AgePyramid from './AgePyramid'
import PopulationLine from './PopulationLine'
import { Chapter, Panel } from './parts'

export interface PeopleLabels {
  eyebrow: string
  pyramidTitle: string
  pyramidCaption: string
  age: string
  men: string
  women: string
  historyTitle: string
  historyCaption: (first: number, last: number) => string
  year: string
  population: string
  splitTitle: string
  splitCaption: string
  town: string
  countryside: string
  economyTitle: string
  gdpNote: (year: number | null) => string
  gdpValue: (value: number) => string
  /** "Fonte" — joined with each card's source. */
  source: string
  censusSource: string
  censusesSource: string
  gdpSource: string
}

export default function PeopleSection({
  people,
  headline,
  lede,
  labels,
  fmt,
  pct,
  short = fmt,
}: {
  people: ProfilePeople
  headline: string | null
  lede: string | null
  labels: PeopleLabels
  fmt: (n: number) => string
  pct: (share: number) => string
  short?: (n: number) => string
}) {
  const source = (s: string) => `${labels.source}: ${s}`
  const history = [...people.history].sort((a, b) => a.year - b.year)
  const { urban, rural } = people
  const split = urban != null && rural != null && urban + rural > 0 ? { urban, rural, total: urban + rural } : null
  return (
    <Chapter id="pessoas" eyebrow={labels.eyebrow} headline={headline} lede={lede}>
      <div className="grid gap-4 lg:grid-cols-[7fr_5fr]">
        {people.pyramid.length > 0 && (
          <Panel title={labels.pyramidTitle} caption={labels.pyramidCaption} source={source(labels.censusSource)}>
            <AgePyramid
              rows={people.pyramid}
              title={labels.pyramidTitle}
              age={labels.age}
              men={labels.men}
              women={labels.women}
              fmt={fmt}
            />
          </Panel>
        )}
        <div className="grid content-start gap-4">
          {history.length > 0 && (
            <Panel
              title={labels.historyTitle}
              caption={labels.historyCaption(history[0].year, history[history.length - 1].year)}
              source={source(labels.censusesSource)}
            >
              <PopulationLine
                points={history}
                title={labels.historyTitle}
                year={labels.year}
                population={labels.population}
                fmt={fmt}
                short={short}
              />
            </Panel>
          )}
          {split && (
            <Panel title={labels.splitTitle} caption={labels.splitCaption} source={source(labels.censusSource)}>
              <div className="flex h-3 overflow-hidden" aria-hidden="true">
                <i className="block bg-dusk-500" style={{ flex: split.urban }} />
                <i className="block bg-terra-600 dark:bg-terra-500" style={{ flex: split.rural }} />
              </div>
              <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
                <div>
                  <dt className="text-ink-muted">{labels.town}</dt>
                  <dd className="tabular-nums text-ink">{`${fmt(split.urban)} · ${pct(split.urban / split.total)}`}</dd>
                </div>
                <div>
                  <dt className="text-ink-muted">{labels.countryside}</dt>
                  <dd className="tabular-nums text-ink">{`${fmt(split.rural)} · ${pct(split.rural / split.total)}`}</dd>
                </div>
              </dl>
            </Panel>
          )}
          {people.gdpPerCapita && (
            <Panel title={labels.economyTitle} source={source(labels.gdpSource)}>
              <p className="text-2xl font-semibold tabular-nums text-ink">{labels.gdpValue(people.gdpPerCapita.value)}</p>
              <p className="text-sm text-ink-muted">{labels.gdpNote(people.gdpPerCapita.year)}</p>
            </Panel>
          )}
        </div>
      </div>
    </Chapter>
  )
}
