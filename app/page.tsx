import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import { buttonClasses } from "@/components/ui/button";
import SignInButton from "./sign-in-button";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 text-center">
      <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">IK Peer Mocks</h1>
      <p className="mt-4 text-lg text-muted">Practice interviews with your peers.</p>

      {error === "auth" && !user && (
        <p className="mt-6 w-full max-w-sm rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
          That sign-in link didn&apos;t work (it may have expired or already been used). Please try
          again.
        </p>
      )}

      {user ? (
        <Link href="/home" className={`${buttonClasses("primary", "lg")} mt-8`}>
          Go to your home
        </Link>
      ) : (
        <SignInButton />
      )}
    </main>
  );
}
