import { LoadingPage } from "@/components/ui/skeleton";
import { RequestsSkeleton } from "./requests-skeleton";

export default function Loading() {
  return (
    <LoadingPage title="My Requests">
      <RequestsSkeleton />
    </LoadingPage>
  );
}
