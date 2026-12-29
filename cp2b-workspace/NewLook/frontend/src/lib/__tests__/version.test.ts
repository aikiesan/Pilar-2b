/**
 * One version everywhere. The citation said 3.1.0 while the news page said
 * 3.8.5, so a reader could not tell which one they had used.
 */
import { readFileSync } from 'fs'
import { join } from 'path'
import pkg from '../../../package.json'
import patchNotes from '@/data/patch-notes.json'

const repo = join(__dirname, '../../../../../..')
const read = (path: string) => readFileSync(join(repo, path), 'utf8')
const NEWLOOK = 'cp2b-workspace/NewLook'

const STATED = {
  'CITATION.cff': /^version: "([\d.]+)"/gm,
  'README.md': /\(Version ([\d.]+)\)/g,
  [`${NEWLOOK}/frontend/src/app/[locale]/cite/page.tsx`]: /(?:Versão |Version |version\s+= \{)(\d+\.\d+\.\d+)/g,
  [`${NEWLOOK}/backend/app/core/config.py`]: /VERSION: str = "([\d.]+)"/g,
  [`${NEWLOOK}/backend/app/main.py`]: /"?version"?(?:=|: )"([\d.]+)"/g,
  [`${NEWLOOK}/backend/pyproject.toml`]: /^version = "([\d.]+)"/gm,
}

it.each(Object.entries(STATED))('%s states the version in package.json', (path, pattern) => {
  const found = [...read(path).matchAll(pattern)].map(match => match[1])
  expect(found.length).toBeGreaterThan(0)
  expect(new Set(found)).toEqual(new Set([pkg.version]))
})

it('the newest news entry is this version', () => {
  expect(patchNotes.entries[0].version).toBe(pkg.version)
})

it('the citations give the year of the release', () => {
  const year = /^date-released: "(\d{4})/m.exec(read('CITATION.cff'))![1]
  const cite = read(`${NEWLOOK}/frontend/src/app/[locale]/cite/page.tsx`)
  const stated = [
    ...cite.matchAll(/NIPE-UNICAMP, (\d{4})\.|\((\d{4})\)\. |pilar2b_(\d{4})|year\s+= \{(\d{4})\}/g),
    ...read('README.md').matchAll(/Aguiar, A\. B\. S\. \((\d{4})\)\.\s+> \*PILAR-2b/g),
  ].map(match => match.slice(1).find(Boolean))
  expect(stated).toEqual(Array(5).fill(year))
})
