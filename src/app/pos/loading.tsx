import { AppShell } from "@/components/app-shell";
import { Skeleton, SkeletonList, SkeletonScreen } from "@/components/ui/skeleton";

/**
 * Point of Sale loading state (Wave 5C, C-03).
 *
 * The shell is the real one, so the title, the content inset, the desktop width
 * and the bottom navigation are already in place and nothing shifts when the
 * picker arrives. From `lg` the blocks follow the page's own two columns.
 */
export default function PosLoading() {
  return (
    <AppShell title="Point of Sale" subtitle="Search products and record a sale." width="wide">
      <SkeletonScreen label="Loading point of sale…">
        <div className="space-y-4 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-6 lg:space-y-0">
          <section>
            <Skeleton className="h-12 rounded-xl" />
            <SkeletonList className="mt-4" rows={4} />
          </section>
          <section>
            <Skeleton className="h-[132px] rounded-xl" />
          </section>
        </div>
      </SkeletonScreen>
    </AppShell>
  );
}
