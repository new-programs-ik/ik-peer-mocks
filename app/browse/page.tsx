import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { buttonClasses } from "@/components/ui/button";
import { PageContainer, PageHeader, EmptyState } from "@/components/ui/page";
import { BoardList, type BoardRequest, type BusyInterval } from "../board/board-list";
import { sortBoardCohortFirst } from "@/lib/peer-cohort";
import {
  standingByRequest,
  type MyActiveMock,
  type MyInvitationRow,
  type Standing,
} from "@/lib/board-standing";

type SessionRow = { start_time: string; end_time: string };

// Browse = the Open Requests board (raise-a-hand), under the app shell.
export default async function BrowsePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const { data: learners } = await supabase.from("learner").select("id, timezone, peer_cohort_id");
  if (!learners || learners.length === 0) redirect("/onboarding");
  const tz = ((learners[0].timezone as string | null) || "UTC") as string;

  const { data: boardData } = await supabase.rpc("get_open_board");
  const board = (boardData as BoardRequest[] | null) ?? [];
  const myCohortId = (learners[0].peer_cohort_id as string | null) ?? null;
  // Requests from the viewer's cohort first (spec 2026-12-11); rest unchanged.
  const requests = myCohortId ? await sortBoardCohortFirst(board, myCohortId) : board;

  // Where I already stand on a request (hand raised, invited, booked), from my
  // own invitations only: the database returns just the ones I am part of. This
  // is what lets a raised hand be withdrawn from here.
  let standing: Record<string, Standing> = {};
  const myId = learners[0].id as string;
  const pendingIds = requests.filter((r) => r.already_pending).map((r) => r.request_id);
  if (pendingIds.length > 0) {
    const { data: mine, error: mineError } = await supabase
      .from("invitation")
      .select("id, request_id, status, origin, inviter_learner_id, invitee_learner_id, proposed_start")
      .in("request_id", pendingIds)
      .in("status", ["pending", "accepted"]);
    // My mocks on those requests that are still on. An accepted invitation
    // alone does not say so: the mock may have been cancelled since.
    const { data: mocks, error: mocksError } = await supabase
      .from("session")
      .select("request_id, status")
      .in("request_id", pendingIds)
      .in("status", ["scheduled", "needs_reconfirmation"]);
    if (mocksError) console.error("[browse] reading my mocks failed:", mocksError.message);
    if (mineError) console.error("[browse] reading my invitations failed:", mineError.message);
    else {
      standing = standingByRequest(
        (mine as MyInvitationRow[] | null) ?? [],
        myId,
        mocksError ? null : ((mocks as MyActiveMock[] | null) ?? []),
      );
    }
  }

  const { data: sessData } = await supabase.rpc("get_my_sessions");
  const busy: BusyInterval[] = ((sessData as SessionRow[] | null) ?? []).map((s) => ({
    start: s.start_time,
    end: s.end_time,
  }));

  return (
    <PageContainer>
      <PageHeader
        title="Browse open requests"
        description="See peers' open requests and raise a hand by proposing one of their times."
      />

      {requests.length === 0 ? (
        <EmptyState
          title="No open requests right now"
          description="There are no eligible open requests for you at the moment. Check back later, or post your own."
          action={
            <a href="/request/new" className={buttonClasses("secondary", "sm")}>
              Request a mock
            </a>
          }
        />
      ) : (
        <BoardList requests={requests} tz={tz} busy={busy} standing={standing} />
      )}
    </PageContainer>
  );
}
