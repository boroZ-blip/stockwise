import { AppShell } from "@/components/app-shell";
import { Skeleton, SkeletonList, SkeletonScreen } from "@/components/ui/skeleton";

/** More loading state (Wave 5C, C-03): account card, then the workspace rows. */
export default function MoreLoading() {
  return (
    <AppShell title="More" subtitle="Manage access, records, and account settings.">
      <SkeletonScreen label="Loading More…">
        <section>
          <Skeleton className="h-[104px] rounded-xl" />
        </section>
        <section>
          <Skeleton className="h-6 w-32 rounded-md" />
          <SkeletonList className="mt-3" rows={4} />
        </section>
      </SkeletonScreen>
    </AppShell>
  );
}
