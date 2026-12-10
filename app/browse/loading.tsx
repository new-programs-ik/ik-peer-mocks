import { LoadingPage, RowsSkeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <LoadingPage title="Browse open requests">
      <RowsSkeleton rows={4} tall />
    </LoadingPage>
  );
}
