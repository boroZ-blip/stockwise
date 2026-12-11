import { AppShell } from "@/components/app-shell";
import { Skeleton, SkeletonList, SkeletonScreen } from "@/components/ui/skeleton";

/**
 * Movement history loading state (Wave 4).
 *
 * Matches the loaded screen: back link, the type-filter chips, then the list.
 * The chips are drawn at their real 44 px height so the filter row never jumps
 * when the buttons replace the blocks.
 */
export default function MovementsLoading() {
  return (
    <AppShell title="Stock Movement History" subtitle="Recorded stock movements, newest first." width="wide">
      <SkeletonScreen label="Loading movement history…">
        <Skeleton className="h-4 w-20 rounded-md" />

        <section>
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-[44px] w-16 rounded-full" />
            <Skeleton className="h-[44px] w-20 rounded-full" />
            <Skeleton className="h-[44px] w-24 rounded-full" />
            <Skeleton className="h-[44px] w-16 rounded-full" />
          </div>
          <SkeletonList className="mt-3" rows={4} />
        </section>
      </SkeletonScreen>
    </AppShell>
  );
}
