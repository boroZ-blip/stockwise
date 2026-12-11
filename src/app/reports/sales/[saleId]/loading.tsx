import { AppShell } from "@/components/app-shell";
import { Skeleton, SkeletonList, SkeletonScreen } from "@/components/ui/skeleton";

/** Sale detail loading state (Wave 4): summary card, items, payment. */
export default function SaleDetailLoading() {
  return (
    <AppShell title="Sale Details" subtitle="Transaction details.">
      <SkeletonScreen label="Loading sale details…">
        <Skeleton className="h-4 w-16 rounded-md" />

        <section>
          <Skeleton className="h-[92px] rounded-xl" />
          <Skeleton className="mt-6 h-6 w-24 rounded-md" />
          <SkeletonList className="mt-3" rows={3} />
        </section>

        <section>
          <Skeleton className="h-6 w-28 rounded-md" />
          <SkeletonList className="mt-3" rows={2} />
        </section>
      </SkeletonScreen>
    </AppShell>
  );
}
