import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { createClient } from "@/utils/supabase/server";
import { getNavCounts, type NavCounts } from "@/lib/nav-counts";
import { AppShell } from "@/components/nav/app-shell";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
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
  // Resolve the signed-in user (if any) + nav badge counts for the app shell.
  // On the public landing/auth pages the shell renders nothing.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let userName: string | null = null;
  let isAdmin = false;
  let counts: NavCounts = { mocks: 0 };
  if (user) {
    // Same server-side admin check as Step 1 (own-row is_admin) — resolved before
    // the shell renders, so the Admin item never flickers for non-admins.
    const { data: learners } = await supabase.from("learner").select("full_name, is_admin").limit(1);
    userName = (learners?.[0]?.full_name as string | null) ?? null;
    isAdmin = learners?.[0]?.is_admin === true;
    counts = await getNavCounts(supabase);
  }

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <AppShell
          authed={!!user}
          userName={userName}
          userEmail={user?.email ?? null}
          counts={counts}
          isAdmin={isAdmin}
        >
          {children}
        </AppShell>
      </body>
    </html>
  );
}
