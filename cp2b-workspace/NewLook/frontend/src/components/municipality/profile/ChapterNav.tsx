/**
 * The chapter bar under the profile's hero (mock "chapters"): one anchor per
 * chapter the page actually renders, held under the site header while the
 * page scrolls. Plain anchors, no script; it scrolls sideways on a phone.
 */
export default function ChapterNav({ label, items }: { label: string; items: { id: string; label: string }[] }) {
  if (items.length < 2) return null
  return (
    <nav aria-label={label} className="sticky top-header z-20 border-b border-line bg-paper/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 sm:px-6 lg:px-8">
        {items.map((item) => (
          <a
            key={item.id}
            href={`#${item.id}`}
            className="inline-flex min-h-[44px] shrink-0 items-center px-3 text-sm text-ink-muted hover:text-ink focus-visible:text-ink"
          >
            {item.label}
          </a>
        ))}
      </div>
    </nav>
  )
}
