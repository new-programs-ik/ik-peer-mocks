import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { interviewTypeLabel } from "../request/interview-types";
import { friendlyTz } from "../request/timezone";
import { RequestActions } from "../request/request-actions";
import { SuggestionsPanel } from "./suggestions-panel";

type SlotRow = { request_id: string; start_time: string; end_time: string; status: string };
type RequestRow = {
  id: string;
  topic: string | null;
  description: string | null;
  role_domain: string | null;
  target_company: string | null;
  level: string | null;
  interview_types: string[] | null;
  cross_country_ok: boolean | null;
  max_sessions: number | null;
  status: string | null;
  created_at: string;
  expires_at: string | null;
};

function fmt(iso: string, tz: string): string {
  return new Date(iso).toLocaleString("en-US", {
    timeZone: tz,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function timeOnly(iso: string, tz: string): string {
  return new Date(iso).toLocaleString("en-US", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
  });
}

function expiresLabel(iso: string | null): string {
  if (!iso) return "";
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "expired";
  const days = Math.ceil(ms / 86_400_000);
  return `expires in ${days} day${days === 1 ? "" : "s"}`;
}

export default async function RequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ created?: string }>;
}) {
  const { created } = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/");
  }

  const { data: learners } = await supabase.from("learner").select("timezone");
  const tz = ((learners?.[0]?.timezone as string | null) || "UTC") as string;

  // Own-row SELECT policy returns only this learner's requests.
  const { data: requests } = await supabase
    .from("request")
    .select(
      "id, topic, description, role_domain, target_company, level, interview_types, cross_country_ok, max_sessions, status, created_at, expires_at",
    )
    .order("created_at", { ascending: false });

  const reqList = (requests as RequestRow[] | null) ?? [];
  const ids = reqList.map((r) => r.id);

  const slotsByReq: Record<string, SlotRow[]> = {};
  if (ids.length > 0) {
    const { data: slots } = await supabase
      .from("slot")
      .select("request_id, start_time, end_time, status")
      .in("request_id", ids)
      .order("start_time", { ascending: true });
    for (const s of (slots as SlotRow[] | null) ?? []) {
      (slotsByReq[s.request_id] ??= []).push(s);
    }
  }

  return (
    <main className="flex flex-1 flex-col items-center px-6 py-16">
      <div className="w-full max-w-2xl">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold tracking-tight">Your requests</h1>
          <Link
            href="/request/new"
            className="rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90"
          >
            Request a mock
          </Link>
        </div>

        {created === "1" && (
          <p className="mt-4 rounded-md bg-green-50 px-4 py-3 text-sm text-green-700 dark:bg-green-950 dark:text-green-300">
            Your request has been posted.
          </p>
        )}

        <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
          Times shown in your timezone:{" "}
          <span className="font-medium">{friendlyTz(tz)}</span> ({tz})
        </p>

        {reqList.length === 0 ? (
          <p className="mt-10 text-center text-gray-500 dark:text-gray-400">
            You haven&apos;t posted any requests yet.
          </p>
        ) : (
          <ul className="mt-6 space-y-5">
            {reqList.map((r) => {
              const slots = slotsByReq[r.id] ?? [];
              const anyBooked = slots.some((s) => s.status !== "open");
              return (
                <li
                  key={r.id}
                  className="rounded-lg border border-black/[.1] p-5 dark:border-white/[.15]"
                >
                  <div className="flex items-start justify-between gap-4">
                    <h2 className="font-medium">{r.topic ?? "(untitled)"}</h2>
                    <span className="shrink-0 rounded-full bg-black/[.06] px-2.5 py-0.5 text-xs dark:bg-white/[.1]">
                      {r.status ?? "—"}
                    </span>
                  </div>

                  <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
                    {[r.role_domain, r.level, r.target_company].filter(Boolean).join(" · ") || "—"}
                    {r.cross_country_ok ? " · cross-country OK" : ""}
                    {` · open to ${r.max_sessions ?? 1} session${(r.max_sessions ?? 1) === 1 ? "" : "s"}`}
                  </p>

                  {r.description && (
                    <p className="mt-3 whitespace-pre-wrap text-sm text-gray-700 dark:text-gray-200">
                      {r.description}
                    </p>
                  )}

                  {r.interview_types && r.interview_types.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {r.interview_types.map((t) => (
                        <span
                          key={t}
                          className="rounded-full border border-black/[.12] px-2.5 py-0.5 text-xs dark:border-white/[.18]"
                        >
                          {interviewTypeLabel(t)}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="mt-4">
                    <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                      Availability
                    </p>
                    <ul className="mt-1 space-y-0.5 text-sm">
                      {slots.length === 0 ? (
                        <li className="text-gray-400">—</li>
                      ) : (
                        slots.map((s, i) => (
                          <li key={i}>
                            {fmt(s.start_time, tz)} – {timeOnly(s.end_time, tz)}
                          </li>
                        ))
                      )}
                    </ul>
                  </div>

                  <div className="mt-4 flex items-center justify-between">
                    <p className="text-xs text-gray-400">{expiresLabel(r.expires_at)}</p>
                    <RequestActions
                      requestId={r.id}
                      status={r.status ?? "open"}
                      anyBooked={anyBooked}
                    />
                  </div>

                  {r.status === "open" && <SuggestionsPanel requestId={r.id} />}
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-10 text-center">
          <Link href="/dashboard" className="text-sm text-gray-500 hover:underline dark:text-gray-400">
            Back to dashboard
          </Link>
        </div>
      </div>
    </main>
  );
}
