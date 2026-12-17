import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/page";
import { getRequestSignals } from "@/lib/request-signals";
import { PastRequestRow, RequestCard, type RequestRow, type SlotRow } from "./request-card";
import { holdsPlace } from "@/lib/request-life";
import { serverClock } from "@/lib/training-stats";

// Async server component (streamed under Suspense): loads the owner's requests +
// their cheap live signals, orders active first, and renders the cards.
export async function RequestsList({ learnerId, tz }: { learnerId: string; tz: string }) {
  const supabase = await createClient();

  const { data: requests } = await supabase
    .from("request")
    .select(
      "id, topic, description, role_domain, target_company, level, interview_types, cross_country_ok, max_sessions, status, created_at, expires_at",
    )
    // Own requests only: while someone is invited to a request, the database
    // also lets them read that one, and it is not theirs to list here.
    .eq("requester_id", learnerId)
    .order("created_at", { ascending: false });
  const reqList = (requests as RequestRow[] | null) ?? [];

  if (reqList.length === 0) {
    return (
      <EmptyState
        title="No requests yet"
        description="Post a request with your free times and we'll line up peers you can practice with."
        action={
          <Link href="/request/new" className={buttonClasses("primary", "sm")}>
            Post a request
          </Link>
        }
      />
    );
  }

  const ids = reqList.map((r) => r.id);
  const slotsByReq: Record<string, SlotRow[]> = {};
  const { data: slots } = await supabase
    .from("slot")
    .select("request_id, start_time, end_time, status")
    .in("request_id", ids)
    .order("start_time", { ascending: true });
  for (const s of (slots as SlotRow[] | null) ?? []) {
    (slotsByReq[s.request_id] ??= []).push(s);
  }

  const signals = await getRequestSignals(
    supabase,
    learnerId,
    reqList.map((r) => ({ id: r.id, cross_country_ok: r.cross_country_ok })),
  );

  // "Active" = open and not expired. An expired request stays "open" in the
  // database (nothing closes it), but it can't be booked any more, so it is
  // listed with the closed ones as "Expired".
  const now = serverClock();
  const active = reqList.filter((r) => holdsPlace(r, now));
  const past = reqList.filter((r) => !holdsPlace(r, now));

  return (
    <div className="mt-6 space-y-8">
      {active.length > 0 && (
        <ul className="stagger space-y-5">
          {active.map((r, i) => (
            <li key={r.id} style={{ "--i": i } as React.CSSProperties}>
              <RequestCard request={r} slots={slotsByReq[r.id] ?? []} signal={signals[r.id]} tz={tz} />
            </li>
          ))}
        </ul>
      )}

      {past.length > 0 && (
        <div>
          <h2 className="font-display text-lg font-semibold text-foreground">Closed &amp; past</h2>
          <ul className="mt-3 divide-y divide-border border-y border-border">
            {past.map((r) => (
              <li key={r.id}>
                <PastRequestRow request={r} slots={slotsByReq[r.id] ?? []} tz={tz} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
