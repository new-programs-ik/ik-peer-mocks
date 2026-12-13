import { HeroSkeleton, LoadingPage, RowsSkeleton } from "@/components/ui/skeleton";
import { GrowTarget } from "@/components/motion/grow";
import { GROW_MOCK_PAGE } from "@/lib/motion";

export default function Loading() {
  return (
    <LoadingPage description={false}>
      {/* Coming from a My Mocks row, the blue block grows out of that row. */}
      <GrowTarget growKey={GROW_MOCK_PAGE} className="mt-6">
        <HeroSkeleton />
      </GrowTarget>
      <RowsSkeleton rows={2} tall />
    </LoadingPage>
  );
}
