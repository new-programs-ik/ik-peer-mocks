import { Bar, LoadingPage } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <LoadingPage title="Request a mock interview">
      <div className="mt-8 space-y-6">
        {[0, 1, 2, 3].map((i) => (
          <div key={i}>
            <Bar className="h-3.5 w-32" />
            <Bar className="mt-2 h-10 w-full" />
          </div>
        ))}
      </div>
    </LoadingPage>
  );
}
