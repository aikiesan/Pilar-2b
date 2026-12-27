/**
 * The result card's small series: one served value a year, as a line over a
 * faint area, from zero. A year without a value breaks the line; nothing is
 * filled in. With fewer than two values there is no series to draw.
 */
import { linePath } from '@/features/monitor/components/SeriesChart';
import { SOURCE_COLOR } from '@/features/monitor/lib/classes';

const W = 306;
const H = 84;
const PAD = 5;

export default function MiniSeries({ label, points, color = SOURCE_COLOR.pam }: {
  label: string;
  points: readonly { year: number; value: number | null }[];
  color?: string;
}) {
  const drawn = points
    .filter((p): p is { year: number; value: number } => p.value !== null)
    .sort((a, b) => a.year - b.year);
  if (drawn.length < 2) return null;
  const first = drawn[0].year;
  const last = drawn[drawn.length - 1];
  const top = Math.max(...drawn.map((p) => p.value)) || 1;
  const x = (year: number) => PAD + ((year - first) * (W - 2 * PAD)) / (last.year - first);
  const y = (value: number) => H - PAD - (value / top) * (H - 2 * PAD);
  const base = H - PAD;
  const line = linePath(drawn, x, y);
  // Each run of the line, closed down to zero.
  const area = line
    .split('M')
    .filter(Boolean)
    .map((run) => {
      const at = run.split('L');
      return `M${at[0].split(',')[0]},${base}L${run}L${at[at.length - 1].split(',')[0]},${base}Z`;
    })
    .join('');

  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="block h-auto w-full">
        <path d={area} fill={color} opacity={0.12} />
        <line x1={PAD} x2={W - PAD} y1={base} y2={base} stroke="rgb(var(--line-strong))" />
        <path data-line="" d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
        <circle cx={x(last.year)} cy={y(last.value)} r={4} fill={color} />
      </svg>
      <figcaption className="flex justify-between text-xs tabular-nums text-ink-muted" aria-hidden="true">
        <span>{first}</span>
        <span>{last.year}</span>
      </figcaption>
    </figure>
  );
}
