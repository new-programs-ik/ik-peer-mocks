import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import RequestForm from "./request-form";

// Protected create-a-request page. Requires a learner row; if none, send the
// user to onboarding (create mode) first.
export default async function NewRequest() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/");
  }

  const { data: learners } = await supabase
    .from("learner")
    .select("id, timezone, primary_domain, role_domain, target_companies, normalized_profile");
  const learner = learners?.[0] ?? null;

  if (!learner) {
    redirect("/onboarding");
  }

  const np = learner.normalized_profile as { output?: { seniority?: string } } | null;
  const targets = learner.target_companies as string[] | null;

  const prefill = {
    learnerId: learner.id as string,
    timezone: (learner.timezone as string | null) ?? "",
    role_domain: ((learner.primary_domain ?? learner.role_domain) as string | null) ?? "",
    target_company: targets && targets.length > 0 ? String(targets[0]) : "",
    level: np?.output?.seniority ?? "",
  };

  return (
    <main className="flex flex-1 flex-col items-center px-6 py-16">
      <div className="w-full max-w-lg">
        <h1 className="text-2xl font-semibold tracking-tight">Request a mock interview</h1>
        <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
          Tell us what you want to practice and when you&apos;re available. We&apos;ve
          pre-filled a few things from your profile — adjust anything.
        </p>
      </div>
      <div className="mt-8 w-full max-w-lg">
        <RequestForm prefill={prefill} />
      </div>
    </main>
  );
}
