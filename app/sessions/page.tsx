import { redirect } from "next/navigation";

// The sessions list now lives under My Mocks (Upcoming + Past tabs). The
// per-session detail page (/sessions/[id]) is unchanged.
export default function SessionsPage() {
  redirect("/mocks?tab=upcoming");
}
