import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import { buttonClasses } from "@/components/ui/button";
import { Wordmark } from "@/components/nav/app-shell";
import { ThemeToggle } from "@/components/nav/theme-toggle";
import SignInButton from "./sign-in-button";
import { PeersCanvas } from "@/components/motion/peers-canvas";

// Facts shown on the landing panel — all true of how the product works.
const FACTS = [
  { big: "90", label: "minute mock interviews" },
  { big: "1:1", label: "with a peer matched to your role" },
  { big: "2×", label: "scorecards: you give one, you get one" },
];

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
    <main className="grid flex-1 md:min-h-dvh md:grid-cols-[1.15fr_1fr]">
      {/* Statement panel (navy in both themes) */}
      <section className="relative flex flex-col justify-between gap-12 overflow-hidden bg-sidebar px-6 py-8 text-white sm:px-12 sm:py-12">
        {/* Drifting dots that link up (decoration, behind the words). */}
        <PeersCanvas />
        <div className="relative flex items-center justify-between">
          <Wordmark className="text-[19px]" />
          <ThemeToggle />
        </div>

        <div className="animate-rise relative">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#4da8f7]">
            Interview Kickstart · peer practice
          </p>
          <h1 className="mt-4 font-display text-[42px] font-semibold leading-[1.02] tracking-tight sm:text-6xl">
            Practice like it&apos;s <br className="hidden sm:inline" />
            the real interview.
          </h1>
          <p className="mt-5 max-w-md text-lg text-sidebar-fg">
            Mock interviews with IK peers, matched to your role, level and time zone.
          </p>
          <Link href="/help" className="mt-4 inline-block text-sm font-semibold text-[#4da8f7] hover:underline">
            See how it works →
          </Link>
        </div>

        <dl className="stagger relative grid grid-cols-3 gap-4 sm:gap-8">
          {FACTS.map((f, i) => (
            <div key={f.label} style={{ "--i": i } as React.CSSProperties} className="border-t-2 border-white/80 pt-3">
              <dt className="num text-4xl font-semibold sm:text-5xl">{f.big}</dt>
              <dd className="mt-2 text-sm text-sidebar-fg">{f.label}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Sign-in */}
      <section className="flex flex-col items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-foreground">
            {user ? "Welcome back" : "Sign in to start training"}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {user
              ? user.email
                ? `You're signed in as ${user.email}.`
                : "You're signed in."
              : "Use your Google account, or get a one-time sign-in link by email."}
          </p>

          {error === "auth" && !user && (
            <p className="mt-6 rounded-md border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
              That sign-in link didn&apos;t work (it may have expired or already been used). Please try
              again.
            </p>
          )}

          {user ? (
            <>
              <Link href="/home" className={`${buttonClasses("primary", "lg")} mt-8 w-full`}>
                Go to your home
              </Link>
              <form action="/auth/signout" method="post" className="mt-4 text-center">
                <button
                  type="submit"
                  className="text-sm text-subtle underline-offset-4 transition-colors hover:text-foreground hover:underline"
                >
                  Not you? Sign out
                </button>
              </form>
            </>
          ) : (
            <SignInButton />
          )}
        </div>
      </section>
    </main>
  );
}
