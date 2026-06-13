import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";

// Clears the Supabase session and sends the user back to the landing page.
// Triggered by the form POST from the dashboard's "Sign out" button.
export async function POST(request: Request) {
  const supabase = await createClient();
  await supabase.auth.signOut();

  const { origin } = new URL(request.url);
  // 303 so the browser follows the redirect with a GET, not another POST.
  return NextResponse.redirect(`${origin}/`, { status: 303 });
}
