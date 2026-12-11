import { AppShell } from "@/components/app-shell";
import { Skeleton, SkeletonList, SkeletonScreen } from "@/components/ui/skeleton";

/**
 * Stockwise AI loading state (Wave 5C, C-03).
 *
 * The AI list now lives in the same shell as every other screen, so its loading
 * state does too: the navigation, the 24 px title and the content width are in
 * place before the conversations arrive.
 */
export default function AiLoading() {
  return (
    <AppShell title="Stockwise AI" subtitle="Inventory assistant · AI">
      <SkeletonScreen label="Loading conversations…">
        <Skeleton className="h-4 w-16 rounded-md" />
        <div className="mt-3 flex items-center gap-2">
          <Skeleton className="h-[44px] flex-1 rounded-xl" />
          <Skeleton className="h-[44px] w-24 rounded-xl" />
        </div>
        <section>
          <Skeleton className="h-6 w-40 rounded-md" />
          <SkeletonList className="mt-3" rows={3} />
        </section>
      </SkeletonScreen>
    </AppShell>
  );
}
