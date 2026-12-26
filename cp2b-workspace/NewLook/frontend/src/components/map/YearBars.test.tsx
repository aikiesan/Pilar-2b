/** The Monitor's years: a bar sets the year, the keyboard moves it, and they play and stop. */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import { barsOf } from '@/lib/monitorYears';
import YearBars, { BarsPicture } from './YearBars';
import { useYearPlayer, YEAR_MS } from './useMonitorYears';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));
let mockReduced = false;
jest.mock('@/lib/mapMotion', () => ({ ...jest.requireActual('@/lib/mapMotion'), prefersReducedMotion: () => mockReduced }));

const years = [2014, 2015, 2016, 2017];
const bars = barsOf([{ year: 2014, value: 1_000_000 }, { year: 2015, value: 2_000_000 }, { year: 2017, value: 1_500_000 }], years);
const setup = (props = {}) => {
  const on = { onYear: jest.fn(), onPlay: jest.fn() };
  return { ...render(<YearBars bars={bars} year={2015} unit="ha" playing={false} {...on} {...props} />), ...on };
};
beforeEach(() => { mockReduced = false; });

describe('YearBars', () => {
  it('has one bar a year, says its total, and sets the year', async () => {
    const { container, onYear } = setup();
    expect(screen.getByRole('radio', { name: /^2015: 2\smi hectares$/ })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: /^2014: 1\smi hectares$/ }));
    expect(onYear).toHaveBeenCalledWith(2014);
    expect(screen.getByRole('radio', { name: '2016: sem dado' })).toBeDisabled();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('moves with the arrows, over an empty year, and stops at the ends', () => {
    const { onYear } = setup();
    const at = screen.getByRole('radio', { name: /^2015/ });
    fireEvent.keyDown(at, { key: 'ArrowRight' });
    expect(onYear).toHaveBeenLastCalledWith(2017);
    fireEvent.keyDown(at, { key: 'Home' });
    expect(onYear).toHaveBeenLastCalledWith(2014);
    fireEvent.keyDown(at, { key: 'End' });
    expect(onYear).toHaveBeenLastCalledWith(2017);
  });

  it('plays and stops, but offers no player to a reader who asked for less motion', () => {
    const { onPlay, unmount } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Ver os anos' }));
    expect(onPlay).toHaveBeenCalledWith(true);
    unmount();
    const playing = setup({ playing: true });
    fireEvent.click(screen.getByRole('button', { name: 'Parar' }));
    expect(playing.onPlay).toHaveBeenCalledWith(false);
    playing.unmount();
    mockReduced = true;
    setup();
    expect(screen.queryByRole('button', { name: 'Ver os anos' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(4);
  });

  it('is a picture with its two ends in words where nothing can be chosen, in m³ for SNIS', () => {
    render(<BarsPicture bars={bars} marked={[2014, 2017]} unit="mil_m3" />);
    expect(screen.getByRole('img', { name: /^1\sbi m³ em 2014, 1,5\sbi m³ em 2017$/ })).toBeInTheDocument();
  });
});

describe('useYearPlayer', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const base = { playing: true, settled: true, year: 2014, next: 2015 as number | null };
  const play = () => {
    const on = { onYear: jest.fn(), onStop: jest.fn() };
    return { ...renderHook((p: typeof base) => useYearPlayer({ ...p, ...on }), { initialProps: base }), ...on };
  };

  it('waits for the map of the year before moving on', () => {
    const { rerender, onYear } = play();
    rerender({ ...base, settled: false });
    act(() => { jest.advanceTimersByTime(YEAR_MS * 3); });
    expect(onYear).not.toHaveBeenCalled();
    rerender(base);
    act(() => { jest.advanceTimersByTime(YEAR_MS); });
    expect(onYear).toHaveBeenCalledWith(2015);
  });

  it('stops after the last year, and at once when told to', () => {
    const { rerender, onYear, onStop } = play();
    rerender({ ...base, playing: false });
    act(() => { jest.advanceTimersByTime(YEAR_MS * 3); });
    expect(onYear).not.toHaveBeenCalled();
    rerender({ ...base, year: 2017, next: null });
    expect(onStop).toHaveBeenCalled();
  });
});
