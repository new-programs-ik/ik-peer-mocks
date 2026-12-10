"use client";

import { useEffect } from "react";
import { JOIN_INTENT_COOKIE, JOIN_INTENT_MAX_AGE, encodeJoinIntent } from "@/lib/cohorts";

// Signed-out visitors: remember which join link they opened, so after Google /
// email sign-in Home can finish joining (via /join/complete). Not sensitive:
// it only holds the join code and the inviter's id.
export function JoinIntent({ code, by }: { code: string; by: string | null }) {
  useEffect(() => {
    const secure = window.location.protocol === "https:" ? "; secure" : "";
    document.cookie =
      `${JOIN_INTENT_COOKIE}=${encodeURIComponent(encodeJoinIntent(code, by))}` +
      `; path=/; max-age=${JOIN_INTENT_MAX_AGE}; samesite=lax${secure}`;
  }, [code, by]);
  return null;
}
