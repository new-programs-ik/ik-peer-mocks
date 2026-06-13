import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import EditForm from "./edit-form";
import { slotToWindow, formatRange, EDIT_MIN_HOURS_AHEAD } from "../../availability";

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

  // Own-row SELECT policy ensures only the owner can load it.
  const { data: reqRows } = await supabase
    .from("request")
    .select("id, topic, description, role_domain, target_company, level, interview_types, max_sessions, status")
    .eq("id", id);
  const request = reqRows?.[0] ?? null;
  if (!request) {
    redirect("/requests");
  }

  const { data: slotRows } = await supabase
    .from("slot")
    .select("id, start_time, end_time, status")
    .eq("request_id", id)
    .order("start_time", { ascending: true });
  const slots = (slotRows as SlotRow[] | null) ?? [];

  const anyBooked = slots.some((s) => s.status !== "open");
  const canEdit = request.status === "open" && !anyBooked;

  if (!canEdit) {
    const reason =
      request.status !== "open"
        ? `This request is "${request.status}" and can no longer be edited.`
        : "This request has a booked session, so its details and time slots are locked. You'd need to cancel that session first (cancellation is coming soon).";
    return (
      <main className="flex flex-1 flex-col items-center justify-center px-6 py-16">
        <section className="w-full max-w-md text-center">
          <h1 className="text-2xl font-semibold tracking-tight">Editing locked</h1>
          <p className="mt-4 text-gray-600 dark:text-gray-300">{reason}</p>
          <Link
            href="/requests"
            className="mt-6 inline-block text-sm text-gray-500 hover:underline dark:text-gray-400"
          >
            Back to your requests
          </Link>
        </section>
      </main>
    );
  }

  // All slots are open here. Slots starting within 24h are locked for editing.
  const nowPlus24 = Date.now() + EDIT_MIN_HOURS_AHEAD * 3600 * 1000;
  const lockedSlots = slots
    .filter((s) => new Date(s.start_time).getTime() <= nowPlus24)
    .map((s) => ({
      label: formatRange(s.start_time, s.end_time, tz),
      reason: "Starts within 24 hours — locked.",
    }));
  const editable = slots.filter((s) => new Date(s.start_time).getTime() > nowPlus24);

  const prefill = {
    requestId: request.id as string,
    tz,
    topic: (request.topic as string | null) ?? "",
    description: (request.description as string | null) ?? "",
    role_domain: (request.role_domain as string | null) ?? "",
    target_company: (request.target_company as string | null) ?? "",
    level: (request.level as string | null) ?? "",
    max_sessions: String((request.max_sessions as number | null) ?? 1),
    interview_types: (request.interview_types as string[] | null) ?? [],
    lockedSlots,
    editableWindows: editable.map((s) => slotToWindow(s.start_time, s.end_time, tz)),
    editableSlotIds: editable.map((s) => s.id),
    lockedCount: lockedSlots.length,
  };

  return (
    <main className="flex flex-1 flex-col items-center px-6 py-16">
      <div className="w-full max-w-lg">
        <h1 className="text-2xl font-semibold tracking-tight">Edit your request</h1>
        <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
          Update the details and your open time windows. Slots that are booked or start
          within 24 hours can&apos;t be changed.
        </p>
      </div>
      <div className="mt-8 w-full max-w-lg">
        <EditForm prefill={prefill} />
      </div>
    </main>
  );
}
