import { AppShell } from "@/components/app-shell";
import { Skeleton, SkeletonList, SkeletonScreen } from "@/components/ui/skeleton";

/** Users loading state (Wave 5C, C-03): back link, then the account rows. */
export default function UsersLoading() {
  return (
    <AppShell title="Users" subtitle="Active and deactivated accounts." width="wide">
      <SkeletonScreen label="Loading users…">
        <Skeleton className="h-4 w-16 rounded-md" />
        <section>
          <SkeletonList className="mt-1" rows={4} />
        </section>
      </SkeletonScreen>
    </AppShell>
  );
}
