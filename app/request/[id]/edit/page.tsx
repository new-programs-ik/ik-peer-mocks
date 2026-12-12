import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import EditForm from "./edit-form";
import { slotToWindow, splitByStarted, windowLabel } from "../../availability";
import { isExpired } from "@/lib/request-life";
import { serverClock } from "@/lib/training-stats";

type SlotRow = { id: string; start_time: string; end_time: string; status: string };

export default async function EditRequest({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/");
  }

  const { data: learners } = await supabase.from("learner").select("timezone");
  const tz = ((learners?.[0]?.timezone as string | null) || "UTC") as string;

  const { data: reqRows } = await supabase
    .from("request")
    .select("id, topic, description, role_domain, target_company, level, interview_types, status, expires_at")
    .eq("id", id);
  const request = reqRows?.[0] ?? null;
  if (!request) {
    redirect("/requests");
  }

  const now = serverClock();
  const expiresAt = (request.expires_at as string | null) ?? null;
  const expired = request.status === "open" && isExpired(expiresAt, now);

  // Editing is allowed only while the request is open (change-and-reconfirm
  // governs bookings; no hard "locked" block anymore) and has not expired: a
  // free time can't be added after the expiry, so there is nothing to edit.
  if (request.status !== "open" || expired) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center px-6 py-16">
        <section className="w-full max-w-md text-center">
          <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">Editing unavailable</h1>
          <p className="mt-4 text-muted">
            {expired
              ? "This request has expired, so it can't be edited. Post a new request to offer new times."
              : "This request is closed, so it can't be edited."}
          </p>
          <Link
            href="/requests"
            className="mt-6 inline-block text-sm text-subtle hover:underline"
          >
            Back to your requests
          </Link>
        </section>
      </main>
    );
  }

  // All currently-active slots (open or booked) are the editable proposed times.
  const { data: slotRows } = await supabase
    .from("slot")
    .select("id, start_time, end_time, status")
    .eq("request_id", id)
    .in("status", ["open", "booked"])
    .order("start_time", { ascending: true });
  const slots = (slotRows as SlotRow[] | null) ?? [];

  // A free time that has already started can no longer be changed, so it stays
  // out of the form. (It used to be listed, and then every save, even a fix to
  // the topic, was refused with "this time has already started".)
  const { upcoming, started } = splitByStarted(slots, now);
  const startedWindows = started.map((s) => slotToWindow(s.start_time, s.end_time, tz));

  const prefill = {
    requestId: request.id as string,
    tz,
    topic: (request.topic as string | null) ?? "",
    description: (request.description as string | null) ?? "",
    role_domain: (request.role_domain as string | null) ?? "",
    target_company: (request.target_company as string | null) ?? "",
    level: (request.level as string | null) ?? "",
    interview_types: (request.interview_types as string[] | null) ?? [],
    // The free times still ahead: the ones this form can change.
    windows: upcoming.map((s) => slotToWindow(s.start_time, s.end_time, tz)),
    // Already started: shown as a note, and kept clear of when adding a time.
    startedWindows,
    startedLabels: started.map(
      (s, i) => `${windowLabel(startedWindows[i])}${s.status === "booked" ? " (booked)" : ""}`,
    ),
    expiresAt,
  };

  return (
    <main className="flex flex-1 flex-col items-center px-6 py-16">
      <div className="w-full max-w-lg">
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">Edit your request</h1>
        <p className="mt-2 text-sm text-subtle">
          Update the details or your free times. Changing the free times cancels invitations
          still waiting and asks anyone already booked to pick a new time; changing only the
          details just lets them know.
        </p>
      </div>
      <div className="mt-8 w-full max-w-lg">
        <EditForm prefill={prefill} />
      </div>
    </main>
  );
}
