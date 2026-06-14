import { redirect } from "next/navigation";

// Invitations now live under My Mocks (Invitations tab).
export default function InvitationsPage() {
  redirect("/mocks?tab=invitations");
}
