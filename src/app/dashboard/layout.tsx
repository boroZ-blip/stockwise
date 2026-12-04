import type { ReactNode } from "react";

import { requireAccount } from "@/lib/auth/session";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  // Server-side gate independent of the proxy and of the UI.
  await requireAccount();

  return <>{children}</>;
}
