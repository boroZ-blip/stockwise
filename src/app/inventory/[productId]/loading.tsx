import { AppShell } from "@/components/app-shell";
import { Skeleton, SkeletonList, SkeletonScreen } from "@/components/ui/skeleton";

/** Product detail loading state (Wave 4): detail cards, then movement history. */
export default function ProductDetailLoading() {
  return (
    <AppShell title="Product Details" subtitle="Recorded product information." width="wide">
      <SkeletonScreen label="Loading product details…">
        <Skeleton className="h-4 w-20 rounded-md" />

        <section>
          <Skeleton className="h-[168px] rounded-xl" />
          <Skeleton className="mt-6 h-6 w-44 rounded-md" />
          <SkeletonList className="mt-3" rows={3} />
        </section>
      </SkeletonScreen>
    </AppShell>
  );
}
