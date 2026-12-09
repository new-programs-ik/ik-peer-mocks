"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";
import { DeleteAccount } from "./delete-account";

// Keeps destructive account actions out of the way for consented users: a
// secondary, collapsed "Danger zone" that must be expanded before the deletion
// options (which themselves require double confirmation) appear.
export function DangerZone() {
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <Card>
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-foreground">Danger zone</h3>
            <p className="mt-1 text-sm text-muted">
              Permanently delete your account and data. This can&apos;t be undone.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="shrink-0 rounded-md border border-danger/40 px-3 py-2 text-sm font-medium text-danger transition-colors hover:bg-danger/10"
          >
            Show options
          </button>
        </div>
      </Card>
    );
  }

  return (
    <div className="rounded-md border border-danger/40 p-3">
      <div className="flex items-center justify-between px-1 pb-2">
        <h3 className="text-sm font-semibold text-danger">Danger zone</h3>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-sm text-subtle hover:text-foreground"
        >
          Hide
        </button>
      </div>
      <DeleteAccount />
    </div>
  );
}
