import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import SignInButton from "./sign-in-button";

export default async function Home() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 text-center">
      <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
        IK Peer Mocks
      </h1>
      <p className="mt-4 text-lg text-gray-500 dark:text-gray-400">
        Practice interviews with your peers.
      </p>

      {user ? (
        <Link
          href="/dashboard"
          className="mt-8 rounded-full bg-foreground px-6 py-3 text-sm font-medium text-background transition-opacity hover:opacity-90"
        >
          Go to your dashboard
        </Link>
      ) : (
        <SignInButton />
      )}
    </main>
  );
}
