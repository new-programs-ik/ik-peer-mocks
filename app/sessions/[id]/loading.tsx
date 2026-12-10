import { HeroSkeleton, LoadingPage, RowsSkeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <LoadingPage description={false}>
      <div className="mt-6">
        <HeroSkeleton />
      </div>
      <RowsSkeleton rows={2} tall />
    </LoadingPage>
  );
}
