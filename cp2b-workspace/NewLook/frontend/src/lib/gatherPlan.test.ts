/** Projeto's two extra choices over Reunir's result: which origins, and how much of them. */
import { averageMw, gatherShareOf, narrowGather, type GatherMember, type GatherResult } from './gather';
import { emptyMapToolState, parseMapToolParams, writeMapToolParams } from './mapTools';

const member = (code: string, agricultural: number, livestock: number, urban: number, unsplit = 0): GatherMember => ({
  code, name: code, lat: -22, lng: -47, km: 10,
  biomethane: agricultural + livestock + urban + unsplit || null,
  bySource: { agricultural, livestock, urban, unsplit },
  dominant: 'agricultural',
});
const members = [member('3500105', 100, 10, 0), member('3500204', 0, 60, 40), member('3500303', 0, 0, 0), member('3500402', 0, 0, 0, 50)];
const all: GatherResult = {
  members, total: 260, bySource: { agricultural: 100, livestock: 70, urban: 40, unsplit: 50 },
  top: [], withoutData: 1, crossesBorder: false,
};
const three = ['agricultural', 'livestock', 'urban'] as const;

it('is the whole result with every origin and everything received', () => {
  const plan = narrowGather(all, three, 1);
  expect(plan.total).toBe(260);
  expect(plan.bySource).toEqual(all.bySource);
  expect(plan.members).toHaveLength(4);
  expect(plan.withoutData).toBe(1);
});

it('keeps only the chosen origins, and who has no split has no part in them', () => {
  const plan = narrowGather(all, ['livestock'], 1);
  expect(plan.total).toBe(70);
  expect(plan.bySource).toEqual({ agricultural: 0, livestock: 70, urban: 0, unsplit: 0 });
  expect(plan.top.map((m) => [m.code, m.amount])).toEqual([['3500204', 60], ['3500105', 10]]);
  expect(plan.members[1].dominant).toBe('livestock');
  expect(plan.members[3].dominant).toBeNull();
});

it('takes the same part of every place', () => {
  const plan = narrowGather(all, three, 0.25);
  expect(plan.total).toBe(65);
  expect(averageMw(plan.total)).toBeCloseTo(averageMw(260) / 4);
  expect(plan.top[0]).toMatchObject({ code: '3500105', amount: 27.5 });
  expect(gatherShareOf(25)).toBe(0.25);
});

it('has nothing without an origin', () => {
  expect(narrowGather(all, [], 1).total).toBe(0);
});

describe('in the link', () => {
  const at = { ...emptyMapToolState().gather, point: { lat: -22.9, lng: -47.06 } };
  it('writes only what differs from everything, and reads it back', () => {
    expect(writeMapToolParams('', { tool: 'gather', gather: at }).toString()).toBe('tool=gather&lat=-22.9000&lng=-47.0600&radius=50');
    const link = writeMapToolParams('scope=sp', { tool: 'gather', gather: { ...at, sources: ['agricultural', 'urban'], take: 25 } });
    expect(link.get('use')).toBe('agricultural,urban');
    expect(link.get('take')).toBe('25');
    expect(parseMapToolParams(link).gather).toMatchObject({ sources: ['agricultural', 'urban'], take: 25 });
    expect(writeMapToolParams(link, { tool: null }).toString()).toBe('scope=sp');
  });
  it('falls back to everything on a bad value, and keeps the radius of a plant named by its municipality', () => {
    expect(parseMapToolParams('tool=gather&use=wind&take=30').gather).toMatchObject({ sources: [...three], take: 100 });
    const hub = writeMapToolParams('', { tool: 'gather', gather: { ...at, point: null, hub: '3509502', radius: 100 } });
    expect(parseMapToolParams(hub).gather).toMatchObject({ hub: '3509502', radius: 100 });
  });
});
