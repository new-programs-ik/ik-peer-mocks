import { Bar, HeroSkeleton, LoadingPage } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <LoadingPage>
      <div className="mt-8 space-y-10">
        <HeroSkeleton />
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="border-t-2 border-border pt-3">
              <Bar className="h-8 w-14" />
              <Bar className="mt-2 h-3.5 w-24" />
            </div>
          ))}
        </div>
      </div>
    </LoadingPage>
  );
}
