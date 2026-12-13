import { Bar, LoadingPage, RowsSkeleton } from "@/components/ui/skeleton";
import { GROW_MOCKS_LIST } from "@/lib/motion";

export default function Loading() {
  return (
    <LoadingPage title="My Mocks">
      <div className="mt-5 flex gap-4 border-b border-border pb-3">
        <Bar className="h-4 w-20" />
        <Bar className="h-4 w-20" />
        <Bar className="h-4 w-12" />
      </div>
      {/* Coming back from a mock's page, that page shrinks into the first row. */}
      <RowsSkeleton rows={3} growKey={GROW_MOCKS_LIST} />
    </LoadingPage>
  );
}
