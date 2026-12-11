import { AppShell } from "@/components/app-shell";
import { Skeleton, SkeletonList, SkeletonScreen } from "@/components/ui/skeleton";

/**
 * Reports loading state (Wave 4).
 *
 * The shell is the real one, so the title, the content inset, the desktop width
 * and the bottom navigation are already in place and nothing shifts when the
 * figures arrive. The blocks follow the page's own structure: a 2×2 summary
 * grid, then the list sections. No figure is shown before the data is read.
 */
export default function ReportsLoading() {
  return (
    <AppShell title="Reports" subtitle="Sales, products and payments for one range." width="wide">
      <SkeletonScreen label="Loading reports…">
        <section>
          <Skeleton className="h-6 w-40 rounded-md" />
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Skeleton className="h-[88px] rounded-xl" />
            <Skeleton className="h-[88px] rounded-xl" />
            <Skeleton className="h-[88px] rounded-xl" />
            <Skeleton className="h-[88px] rounded-xl" />
          </div>
        </section>

        <section>
          <Skeleton className="h-6 w-56 rounded-md" />
          <SkeletonList className="mt-3" />
        </section>

        <section>
          <Skeleton className="h-6 w-52 rounded-md" />
          <SkeletonList className="mt-3" rows={2} />
        </section>
      </SkeletonScreen>
    </AppShell>
  );
}
