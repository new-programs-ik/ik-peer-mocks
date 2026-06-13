"use client";

import { createClient } from "@/utils/supabase/client";

// Starts the Google OAuth flow. Supabase redirects the browser to Google,
// then Google redirects back to /auth/callback with a one-time code.
export default function SignInButton() {
  async function signIn() {
    const supabase = createClient();
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
  }

  return (
    <button
      onClick={signIn}
      className="mt-8 rounded-full bg-foreground px-6 py-3 text-sm font-medium text-background transition-opacity hover:opacity-90"
    >
      Sign in with Google
    </button>
  );
}
