import type { Metadata } from "next";
import { Bricolage_Grotesque, Inter_Tight } from "next/font/google";
import { cookies } from "next/headers";
import "./globals.css";
import { createClient } from "@/utils/supabase/server";
import { getNavCounts, type NavCounts } from "@/lib/nav-counts";
import { AppShell } from "@/components/nav/app-shell";
import { THEME_BOOT_SCRIPT, THEME_COOKIE, parseTheme } from "@/lib/theme";

// UI text.
const interTight = Inter_Tight({
  variable: "--font-inter-tight",
  subsets: ["latin"],
});

// Display: page titles, hero headings and the big scoreboard numbers.
const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "IK Peer Mocks",
  description: "Practice interviews with your peers.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Saved theme choice (if any). Without one, the boot script in <head> applies
  // the device setting before first paint.
  const savedTheme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);

  // Resolve the signed-in user (if any) + nav badge counts for the app shell.
  // On the public landing/auth pages the shell renders nothing.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let userName: string | null = null;
  let who = "me";
  let isAdmin = false;
  let counts: NavCounts = { mocks: 0 };
  if (user) {
    // Same server-side admin check as Step 1 (own-row is_admin) — resolved before
    // the shell renders, so the Admin item never flickers for non-admins.
    const { data: learners } = await supabase.from("learner").select("id, full_name, is_admin").limit(1);
    userName = (learners?.[0]?.full_name as string | null) ?? null;
    who = (learners?.[0]?.id as string | undefined)?.slice(0, 8) ?? who;
    isAdmin = learners?.[0]?.is_admin === true;
    counts = await getNavCounts(supabase, (learners?.[0]?.id as string | undefined) ?? null);
  }

  return (
    <html
      lang="en"
      data-theme={savedTheme ?? undefined}
      // The boot script may set data-theme before React hydrates.
      suppressHydrationWarning
      className={`${interTight.variable} ${bricolage.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <AppShell
          authed={!!user}
          userName={userName}
          userEmail={user?.email ?? null}
          who={who}
          counts={counts}
          isAdmin={isAdmin}
        >
          {children}
        </AppShell>
      </body>
    </html>
  );
}
