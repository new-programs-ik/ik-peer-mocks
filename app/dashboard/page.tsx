import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";

// Protected page. If there is no signed-in user, bounce to the landing page.
export default async function Dashboard() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/");
  }

  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 text-center">
      <p className="text-lg">
        You&apos;re signed in as{" "}
        <span className="font-medium">{user.email}</span>
      </p>

      <form action="/auth/signout" method="post">
        <button
          type="submit"
          className="mt-8 rounded-full border border-black/[.12] px-6 py-3 text-sm font-medium transition-colors hover:bg-black/[.04] dark:border-white/[.18] dark:hover:bg-white/[.06]"
        >
          Sign out
        </button>
      </form>
    </main>
  );
}
