import { Bar, LoadingPage, RowsSkeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <LoadingPage title="My Mocks">
      <div className="mt-5 flex gap-4 border-b border-border pb-3">
        <Bar className="h-4 w-20" />
        <Bar className="h-4 w-20" />
        <Bar className="h-4 w-12" />
      </div>
      <RowsSkeleton rows={3} />
    </LoadingPage>
  );
}
