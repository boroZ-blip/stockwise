import { AppShell } from "@/components/app-shell";
import { Skeleton, SkeletonList, SkeletonScreen } from "@/components/ui/skeleton";

/**
 * Inventory loading state (Wave 4, moved into the shell in Wave 5C).
 *
 * The shell is the real one, so the tab bar and the desktop width no longer
 * disappear while the list is read, and the search and filter row keeps its
 * geometry so the controls arrive without a jump.
 */
export default function InventoryLoading() {
  return (
    <AppShell title="Inventory" subtitle="Products, stock levels and movements." width="wide">
      <SkeletonScreen label="Loading inventory…">
        <div className="mb-4 grid grid-cols-2 gap-2">
          <Skeleton className="h-[52px] rounded-xl" />
          <Skeleton className="h-[52px] rounded-xl" />
        </div>

        <section>
          <Skeleton className="h-12 rounded-xl" />
          <div className="mt-3 flex flex-wrap gap-2">
            <Skeleton className="h-[44px] w-16 rounded-full" />
            <Skeleton className="h-[44px] w-24 rounded-full" />
            <Skeleton className="h-[44px] w-24 rounded-full" />
            <Skeleton className="h-[44px] w-20 rounded-full" />
          </div>
          <SkeletonList className="mt-4" rows={4} />
        </section>
      </SkeletonScreen>
    </AppShell>
  );
}
