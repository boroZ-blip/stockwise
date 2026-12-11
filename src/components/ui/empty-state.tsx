import type { ComponentType, ReactNode, SVGProps } from "react";

/**
 * One empty state (SW-UIX-26).
 *
 * An icon in a soft tile, a one-line title, one explanatory sentence and — only
 * when a real destination exists — one action. The action is passed in as a
 * node: a caller that has no valid next step passes nothing rather than
 * inventing one, and a role without the permission never receives the action
 * because the caller checks it first.
 *
 * The card geometry is the approved surface: 12 px radius, 1 px line border,
 * no shadow.
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  level = 2,
  className = "",
}: {
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  title: string;
  description: string;
  action?: ReactNode;
  level?: 2 | 3;
  className?: string;
}) {
  const Tag = level === 2 ? "h2" : "h3";

  return (
    <section
      className={`rounded-xl border border-line bg-surface p-4 ${className}`.trim()}
    >
      <span className="flex size-12 items-center justify-center rounded-xl bg-chip text-muted">
        <Icon className="size-6" />
      </span>
      <Tag className="mt-3 text-base font-semibold leading-5 text-ink">{title}</Tag>
      <p className="mt-1 text-sm leading-relaxed text-body">{description}</p>
      {action ? <div className="mt-3">{action}</div> : null}
    </section>
  );
}
