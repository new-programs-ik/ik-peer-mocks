import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import EditForm from "./edit-form";
import { slotToWindow } from "../../availability";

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
    .select("id, topic, description, role_domain, target_company, level, interview_types, status")
    .eq("id", id);
  const request = reqRows?.[0] ?? null;
  if (!request) {
    redirect("/requests");
  }

  // Editing is allowed only while the request is open (change-and-reconfirm
  // governs bookings; no hard "locked" block anymore).
  if (request.status !== "open") {
    return (
      <main className="flex flex-1 flex-col items-center justify-center px-6 py-16">
        <section className="w-full max-w-md text-center">
          <h1 className="text-2xl font-semibold tracking-tight">Editing unavailable</h1>
          <p className="mt-4 text-gray-600 dark:text-gray-300">
            This request is &ldquo;{request.status}&rdquo; and can&apos;t be edited.
          </p>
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

  // All currently-active slots (open or booked) are the editable proposed times.
  const { data: slotRows } = await supabase
    .from("slot")
    .select("id, start_time, end_time, status")
    .eq("request_id", id)
    .in("status", ["open", "booked"])
    .order("start_time", { ascending: true });
  const slots = (slotRows as SlotRow[] | null) ?? [];

  const prefill = {
    requestId: request.id as string,
    tz,
    topic: (request.topic as string | null) ?? "",
    description: (request.description as string | null) ?? "",
    role_domain: (request.role_domain as string | null) ?? "",
    target_company: (request.target_company as string | null) ?? "",
    level: (request.level as string | null) ?? "",
    interview_types: (request.interview_types as string[] | null) ?? [],
    windows: slots.map((s) => slotToWindow(s.start_time, s.end_time, tz)),
    // Original slot signatures (UTC ISO) to detect a time/slot change on save.
    originalSlots: slots.map((s) => `${new Date(s.start_time).toISOString()}|${new Date(s.end_time).toISOString()}`),
  };

  return (
    <main className="flex flex-1 flex-col items-center px-6 py-16">
      <div className="w-full max-w-lg">
        <h1 className="text-2xl font-semibold tracking-tight">Edit your request</h1>
        <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
          Update the details or your time windows. Changing any time will ask invited and
          confirmed people to reconfirm; detail-only changes just notify them.
        </p>
      </div>
      <div className="mt-8 w-full max-w-lg">
        <EditForm prefill={prefill} />
      </div>
    </main>
  );
}
