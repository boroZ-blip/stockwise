/**
 * Honest placeholder for a section whose business module is not implemented.
 *
 * Phase 1.5 aligns the shell and three screens; POS, inventory management and
 * reports remain Phase 2 work. The card states that plainly and carries the
 * design's pill treatment so it is never mistaken for live data.
 */
export function ModulePlanned({ title, description }: { title: string; description: string }) {
  return (
    <section className="rounded-xl border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-base font-semibold leading-6 text-ink">{title}</h2>
        <span className="inline-flex h-[26px] shrink-0 items-center rounded-full bg-chip px-2.5 text-xs font-semibold leading-none text-body">
          Phase 2
        </span>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-body">{description}</p>
    </section>
  );
}
