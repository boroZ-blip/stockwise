import type { ReactNode } from "react";

import type { Role } from "@/lib/auth/roles";

type Tone = "neutral" | "brand" | "warning";

const TONES: Record<Tone, string> = {
  neutral: "border-line bg-shell text-muted",
  brand: "border-brand/15 bg-brand-soft text-brand-strong",
  warning: "border-amber-200 bg-amber-50 text-amber-800",
};

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: Tone }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

export function RoleBadge({ role }: { role: Role }) {
  return <Badge tone="brand">{role}</Badge>;
}
