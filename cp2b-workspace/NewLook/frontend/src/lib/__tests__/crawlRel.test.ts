import { crawlRel } from '../crawlRel'

it('marks a link with a query string nofollow', () => {
  expect(crawlRel('/map?m=3537503')).toBe('nofollow')
  expect(crawlRel('/calculator?m=3537503&a=poultry')).toBe('nofollow')
  expect(crawlRel('/compare?ids=3537503')).toBe('nofollow')
})

it('leaves a plain path to be followed', () => {
  expect(crawlRel('/calculator')).toBeUndefined()
  expect(crawlRel('/data/livestock/poultry')).toBeUndefined()
  expect(crawlRel('#vizinhos')).toBeUndefined()
})
