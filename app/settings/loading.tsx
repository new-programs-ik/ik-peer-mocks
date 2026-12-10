import { LoadingPage, RowsSkeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <LoadingPage title="Settings" description={false}>
      <RowsSkeleton rows={2} tall />
    </LoadingPage>
  );
}
