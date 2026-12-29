'use client'

/**
 * One control for every "choose one of N" in the Monitor: quantity, source,
 * level. Selected = a sunken step and a terra underline, never a filled pill.
 * A disabled option stays visible, struck through, with its reason in `title`.
 * Takes any number of options, so a fourth source can be added without layout work.
 */
export interface SegmentOption<T extends string> {
  value: T
  label: string
  disabled?: boolean
  reason?: string
}

export default function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: SegmentOption<T>[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div
      role='group'
      aria-label={label}
      className='flex overflow-hidden rounded-lg border border-line-strong'
    >
      {options.map(option => {
        const pressed = option.value === value
        return (
          <button
            key={option.value}
            type='button'
            aria-pressed={pressed}
            aria-disabled={option.disabled || undefined}
            title={option.disabled ? option.reason : undefined}
            onClick={() => {
              if (!option.disabled && !pressed) onChange(option.value)
            }}
            className={[
              'inline-flex min-h-10 flex-1 items-center justify-center gap-1 whitespace-nowrap border-r border-line-strong px-1.5 text-[0.8125rem] transition-colors duration-100 last:border-r-0',
              'focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-terra-600',
              option.disabled
                ? 'cursor-not-allowed bg-paper text-ink-muted line-through'
                : pressed
                  ? 'bg-paper-sunken font-bold text-ink shadow-[inset_0_-3px_0_rgb(var(--terra))]'
                  : 'bg-paper text-ink hover:bg-paper-sunken active:bg-line',
            ].join(' ')}
          >
            {pressed && <span aria-hidden='true' className='inline-block h-2 w-2 flex-none bg-ink' />}
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
