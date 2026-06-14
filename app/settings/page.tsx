import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { PrivacyControls } from "./privacy-controls";
import { DeleteAccount } from "./delete-account";

export const metadata = { title: "Settings — IK Peer Mocks" };

export default async function SettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const { data: learners } = await supabase
    .from("learner")
    .select("id, participation_mode, consent_status");
  const me = learners?.[0] as { participation_mode: string | null } | undefined;
  if (!me) redirect("/onboarding");

  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-10 sm:py-14">
      <Link
        href="/dashboard"
        className="inline-flex items-center gap-1.5 text-sm text-subtle transition-colors hover:text-foreground"
      >
        <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
          <path
            fillRule="evenodd"
            d="M12.79 5.23a.75.75 0 0 1 0 1.06L9.06 10l3.73 3.71a.75.75 0 1 1-1.06 1.06l-4.25-4.24a.75.75 0 0 1 0-1.06l4.25-4.24a.75.75 0 0 1 1.06 0Z"
            clipRule="evenodd"
          />
        </svg>
        Back to dashboard
      </Link>

      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
        Settings
      </h1>
      <h2 className="mt-6 text-sm font-semibold uppercase tracking-wide text-subtle">
        Privacy &amp; participation
      </h2>

      <div className="mt-3 space-y-4">
        <PrivacyControls currentMode={(me.participation_mode as string) || "named"} />
        <DeleteAccount />
      </div>
    </main>
  );
}
