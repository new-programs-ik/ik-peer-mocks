"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { grantAdmin, revokeAdmin } from "../actions";
import type { AdminRow } from "@/lib/admin/data";

export function AdminManager({
  admins,
  protectedEmail,
  selfLearnerId,
}: {
  admins: AdminRow[];
  protectedEmail: string;
  selfLearnerId: string;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function onGrant(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await grantAdmin(email);
    setBusy(false);
    setMsg({ kind: res.ok ? "ok" : "err", text: res.message });
    if (res.ok) {
      setEmail("");
      router.refresh();
    }
  }

  async function onRevoke(row: AdminRow) {
    if (!window.confirm(`Revoke admin access from ${row.email ?? "this learner"}?`)) return;
    setBusy(true);
    setMsg(null);
    const res = await revokeAdmin(row.id);
    setBusy(false);
    setMsg({ kind: res.ok ? "ok" : "err", text: res.message });
    if (res.ok) router.refresh();
  }

  return (
    <div className="space-y-6">
      {/* Grant */}
      <section data-tour="admin-grant" className="rounded-md border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold text-foreground">Grant admin</h2>
        <p className="mt-1 text-sm text-muted">
          Enter an email. If they don&apos;t have an account yet, we create a pending admin record so
          they become an admin the moment they sign in.
        </p>
        <form onSubmit={onGrant} className="mt-3 flex flex-wrap items-center gap-2">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            aria-required
            aria-label="Email to grant admin (required)"
            placeholder="person@example.com"
            className="h-9 w-64 rounded-md border border-border-strong bg-surface px-3 text-sm text-foreground outline-none focus:border-ring"
          />
          <button
            type="submit"
            disabled={busy}
            className="h-9 rounded-md bg-foreground px-3 text-sm font-medium text-background hover:opacity-90 disabled:opacity-50"
          >
            {busy ? "Working…" : "Grant admin"}
          </button>
        </form>
      </section>

      {msg && (
        <p className={`text-sm ${msg.kind === "ok" ? "text-conf-high" : "text-danger"}`}>{msg.text}</p>
      )}

      {/* Current admins */}
      <section data-tour="admin-list" className="overflow-hidden rounded-md border border-border bg-surface">
        <table className="w-full text-sm">
          <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-subtle">
            <tr>
              <th className="px-4 py-2.5 font-medium">Name</th>
              <th className="px-4 py-2.5 font-medium">Email</th>
              <th className="px-4 py-2.5 font-medium" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {admins.map((a) => {
              const isProtected = (a.email ?? "").trim().toLowerCase() === protectedEmail;
              const isSelf = a.id === selfLearnerId;
              return (
                <tr key={a.id}>
                  <td className="px-4 py-2.5 text-foreground">
                    {a.full_name ?? "—"}
                    {isSelf && <span className="ml-2 text-xs text-subtle">(you)</span>}
                  </td>
                  <td className="px-4 py-2.5 text-muted">
                    {a.email ?? "—"}
                    {isProtected && (
                      <span className="ml-2 rounded-sm bg-warning/15 px-1.5 py-0.5 text-[10px] font-semibold text-warning">
                        protected
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {isProtected ? (
                      <span className="text-xs text-subtle">can&apos;t be removed</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onRevoke(a)}
                        disabled={busy}
                        className="text-sm font-medium text-danger hover:opacity-80 disabled:opacity-50"
                      >
                        Revoke
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
