/** The plate number set in a circle, a mark that means "plate" wherever it appears. */
export default function PlateNumber({ n, label }: { n: number; label: string }) {
  return (
    <span className='flex items-center gap-2 text-[0.8125rem] text-ink-muted'>
      <span aria-hidden='true' className='inline-flex h-6 w-6 items-center justify-center rounded-full border border-ink font-mono text-xs text-ink'>
        {n}
      </span>
      {label}
    </span>
  )
}

