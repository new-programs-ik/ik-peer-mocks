import Link from "next/link";
import { requireAdmin } from "@/lib/admin/guard";
import { logAdmin } from "@/lib/admin/audit";
import { adminTime } from "@/lib/admin/format";
import { cn } from "@/components/ui/cn";
import { readableName } from "@/lib/display-name";
import { SUPPORT_EMAIL } from "@/lib/support";
import {
  FEEDBACK_KINDS,
  KIND_LABEL,
  isFeedbackKind,
  pageLabel,
  summarizeFeedback,
  type FeedbackKind,
} from "@/lib/product-feedback";
import { FEEDBACK_LIST_LIMIT, listFeedback } from "@/lib/product-feedback-store";

const KIND_STYLE: Record<FeedbackKind, string> = {
  idea: "bg-primary-soft text-primary",
  problem: "bg-danger/10 text-danger",
  praise: "bg-success-soft text-success",
};

function chip(active: boolean) {
  return cn(
    "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium transition-colors",
    active
      ? "border-primary bg-primary text-on-primary"
      : "border-border-strong bg-surface text-foreground hover:border-foreground/40 hover:bg-surface-muted",
  );
}

// "Send feedback" messages from members (lib/product-feedback-store.ts reads
// them with the service role, behind the admin gate). Viewing is logged.
export default async function AdminFeedback({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; members?: string }>;
}) {
  const ctx = await requireAdmin();
  const { kind: kindParam, members } = await searchParams;
  const kind = isFeedbackKind(kindParam) ? kindParam : null;
  const membersOnly = members === "1";
  await logAdmin(ctx.learnerId, "view_feedback", { detail: { kind, membersOnly } });

  const all = await listFeedback();
  const pool = membersOnly ? all.filter((r) => !r.sender?.isTest) : all;
  const summary = summarizeFeedback(pool);
  const tagged = FEEDBACK_KINDS.reduce((n, k) => n + summary.byKind[k], 0);
  // A message about several things shows under each of its types.
  const rows = kind ? pool.filter((r) => r.kinds.includes(kind)) : pool;

  const href = (k: FeedbackKind | null, m: boolean) => {
    const p = new URLSearchParams();
    if (k) p.set("kind", k);
    if (m) p.set("members", "1");
    const s = p.toString();
    return `/admin/feedback${s ? `?${s}` : ""}`;
  };

  return (
    <div className="space-y-5">
      <div data-tour="admin-feedback-intro">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">Feedback</h1>
        <p className="mt-1 text-sm text-muted">
          What members sent with &ldquo;Send feedback&rdquo;: a rating, what it&apos;s about and their own words.
          Newest first. Each new message is also emailed to {SUPPORT_EMAIL}.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-md border border-border bg-surface p-3">
          <p className="text-xs font-medium uppercase tracking-wide text-subtle">Messages</p>
          <p className="num mt-1 text-2xl font-semibold text-foreground">{summary.count}</p>
        </div>
        <div className="rounded-md border border-border bg-surface p-3">
          <p className="text-xs font-medium uppercase tracking-wide text-subtle">Average rating</p>
          <p className="num mt-1 text-2xl font-semibold text-foreground">
            {summary.average === null ? "—" : `${summary.average.toFixed(1)}`}
            {summary.average !== null && <span className="text-sm font-medium text-subtle"> / 5</span>}
          </p>
        </div>
        {FEEDBACK_KINDS.map((k) => (
          <div key={k} className="rounded-md border border-border bg-surface p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-subtle">{KIND_LABEL[k]}</p>
            <p className="num mt-1 text-2xl font-semibold text-foreground">{summary.byKind[k]}</p>
          </div>
        ))}
      </div>

      {tagged > summary.count && (
        <p className="-mt-2 text-xs text-subtle">
          Some messages are about more than one thing, so they count under each of their types.
        </p>
      )}

      <nav aria-label="Filter feedback" data-tour="admin-feedback-filters" className="flex flex-wrap items-center gap-2">
        <Link href={href(null, membersOnly)} aria-current={kind === null ? "true" : undefined} className={chip(kind === null)}>
          All
        </Link>
        {FEEDBACK_KINDS.map((k) => (
          <Link key={k} href={href(k, membersOnly)} aria-current={kind === k ? "true" : undefined} className={chip(kind === k)}>
            {KIND_LABEL[k]}
          </Link>
        ))}
        <span className="mx-1 hidden h-6 w-px bg-border sm:block" aria-hidden="true" />
        <Link href={href(kind, !membersOnly)} aria-pressed={membersOnly} className={chip(membersOnly)}>
          {membersOnly ? "Test accounts hidden" : "Hide test accounts"}
        </Link>
      </nav>

      {rows.length === 0 ? (
        <p className="rounded-md border border-border bg-surface px-4 py-8 text-center text-sm text-subtle">
          {all.length === 0 ? "No feedback yet." : "No feedback matches these filters."}
        </p>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.id} className="rounded-md border border-border bg-surface p-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                {r.kinds.map((k) => (
                  <span key={k} className={cn("rounded-sm px-2 py-0.5 text-xs font-semibold", KIND_STYLE[k])}>
                    {KIND_LABEL[k]}
                  </span>
                ))}
                <span className="num font-semibold text-foreground">{r.rating}/5</span>
                <span className="text-muted">
                  {pageLabel(r.page)}
                  {r.page && <span className="text-subtle"> · {r.page}</span>}
                </span>
                <span className="ml-auto text-xs text-subtle">{adminTime(r.createdAt)}</span>
              </div>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm text-foreground">{r.message}</p>
              <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                <span>From</span>
                {r.sender ? (
                  <Link href={`/admin/learners/${r.sender.id}`} className="font-semibold text-primary hover:underline">
                    {readableName(r.sender.name) ?? "Unnamed member"}
                  </Link>
                ) : (
                  <span>a removed account</span>
                )}
                {r.sender?.isTest && (
                  <span className="rounded-sm bg-surface-muted px-1.5 py-0.5 text-[10px] font-semibold text-subtle">test</span>
                )}
                <span aria-hidden="true">·</span>
                {r.contactOk && r.sender?.email ? (
                  <span>
                    OK to contact:{" "}
                    <a href={`mailto:${r.sender.email}`} className="font-semibold text-primary hover:underline">
                      {r.sender.email}
                    </a>
                  </span>
                ) : (
                  <span>Didn&apos;t ask to be contacted</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {all.length >= FEEDBACK_LIST_LIMIT && (
        <p className="text-xs text-subtle">Showing the newest {FEEDBACK_LIST_LIMIT} messages.</p>
      )}
    </div>
  );
}
