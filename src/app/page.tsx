import { redirect } from "next/navigation";

import { getCurrentAccount } from "@/lib/auth/session";

export default async function RootPage() {
  const account = await getCurrentAccount();

  if (!account) redirect("/login");
  if (account.status !== "active") redirect("/unauthorized");

  redirect("/dashboard");
}
