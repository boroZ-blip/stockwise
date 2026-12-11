import { AppShell } from "@/components/app-shell";
import { Skeleton, SkeletonList, SkeletonScreen } from "@/components/ui/skeleton";

/** Audit Trail loading state (Wave 5C, C-03): back link, then the log rows. */
export default function AuditTrailLoading() {
  return (
    <AppShell title="Audit Trail" subtitle="Who did what, newest first." width="wide">
      <SkeletonScreen label="Loading audit trail…">
        <Skeleton className="h-4 w-16 rounded-md" />
        <section>
          <SkeletonList className="mt-1" rows={5} />
        </section>
      </SkeletonScreen>
    </AppShell>
  );
}
