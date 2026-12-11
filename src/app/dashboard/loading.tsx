import { AppShell } from "@/components/app-shell";
import { Skeleton, SkeletonScreen } from "@/components/ui/skeleton";

/**
 * Dashboard loading state (Wave 4, moved into the shell in Wave 5C).
 *
 * The shell is the real one, so the navigation, the skip link and the desktop
 * width are in place before the figures arrive, and the layout does not jump.
 * The blocks follow the page's own two columns from `lg`.
 */
export default function DashboardLoading() {
  return (
    <AppShell title="Dashboard" subtitle="Your business overview" width="wide">
      <SkeletonScreen label="Loading dashboard…">
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-start lg:gap-6">
          <div className="grid gap-5">
            <section>
              <Skeleton className="h-6 w-24 rounded-md" />
              <Skeleton className="mt-3 h-[76px] rounded-xl" />
            </section>
            <section>
              <Skeleton className="h-6 w-32 rounded-md" />
              <Skeleton className="mt-3 h-[240px] rounded-xl" />
            </section>
            <section>
              <Skeleton className="h-6 w-28 rounded-md" />
              <Skeleton className="mt-3 h-[150px] rounded-xl" />
            </section>
          </div>
          <div className="grid gap-5">
            <section>
              <Skeleton className="h-6 w-32 rounded-md" />
              <div className="mt-3 grid grid-cols-3 gap-3">
                <Skeleton className="h-[80px] rounded-xl" />
                <Skeleton className="h-[80px] rounded-xl" />
                <Skeleton className="h-[80px] rounded-xl" />
              </div>
            </section>
            <section>
              <Skeleton className="h-6 w-32 rounded-md" />
              <Skeleton className="mt-3 h-[220px] rounded-xl" />
            </section>
          </div>
        </div>
      </SkeletonScreen>
    </AppShell>
  );
}
