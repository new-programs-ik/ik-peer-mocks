import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { buttonClasses } from "@/components/ui/button";
import { PageContainer, PageHeader, EmptyState } from "@/components/ui/page";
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
    <PageContainer>
      <PageHeader
        title="My Requests"
        description={`Your practice requests · times in ${friendlyTz(tz)}.`}
        action={
          <Link href="/request/new" className={buttonClasses("primary", "sm")}>
            Request a mock
          </Link>
        }
      />

      {created === "1" && (
        <p className="mt-4 rounded-md border border-conf-high-soft bg-conf-high-soft px-4 py-3 text-sm text-conf-high">
          Your request has been posted.
        </p>
      )}

      {reqList.length === 0 ? (
        <EmptyState
          title="No requests yet"
          description="Post a request with your availability and we'll suggest peers you can invite."
          action={
            <Link href="/request/new" className={buttonClasses("primary", "sm")}>
              Request a mock
            </Link>
          }
        />
      ) : (
        <ul className="mt-6 space-y-5">
            {reqList.map((r) => {
              const slots = slotsByReq[r.id] ?? [];
              const anyBooked = slots.some((s) => s.status !== "open");
              return (
                <li
                  key={r.id}
                  className="rounded-2xl border border-border bg-surface p-5 shadow-card"
                >
                  <div className="flex items-start justify-between gap-4">
                    <h2 className="font-semibold text-foreground">{r.topic ?? "(untitled)"}</h2>
                    <span className="shrink-0 rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-medium text-muted">
                      {r.status ?? "—"}
                    </span>
                  </div>

                  <p className="mt-1 text-sm text-muted">
                    {[r.role_domain, r.level, r.target_company].filter(Boolean).join(" · ") || "—"}
                    {r.cross_country_ok ? " · cross-country OK" : ""}
                    {` · open to ${r.max_sessions ?? 1} session${(r.max_sessions ?? 1) === 1 ? "" : "s"}`}
                  </p>

                  {r.description && (
                    <p className="mt-3 whitespace-pre-wrap text-sm text-foreground">
                      {r.description}
                    </p>
                  )}

                  {r.interview_types && r.interview_types.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {r.interview_types.map((t) => (
                        <span
                          key={t}
                          className="rounded-full border border-border px-2.5 py-0.5 text-xs text-muted"
                        >
                          {interviewTypeLabel(t)}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="mt-4">
                    <p className="text-xs font-medium text-subtle">Availability</p>
                    <ul className="mt-1 space-y-0.5 text-sm text-foreground">
                      {slots.length === 0 ? (
                        <li className="text-subtle">—</li>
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
                    <p className="text-xs text-subtle">{expiresLabel(r.expires_at)}</p>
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
    </PageContainer>
  );
}
