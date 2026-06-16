// LinkedIn profile URL normalize + validate. Client- and server-safe (no imports)
// so the form and the save action share one rule.

// Accepts a LinkedIn profile URL (with or without protocol/www) and returns the
// normalized https form. A valid value must point at a linkedin.com profile path
// (linkedin.com/in/<handle> or linkedin.com/pub/<...>).
export function normalizeLinkedIn(raw: string | null | undefined): { ok: boolean; value: string } {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return { ok: false, value: "" };

  // Normalize to an https URL we can parse.
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let host: string;
  let path: string;
  try {
    const u = new URL(withProto);
    host = u.hostname.toLowerCase().replace(/^www\./, "");
    path = u.pathname.replace(/\/+$/, ""); // drop trailing slash(es)
  } catch {
    return { ok: false, value: "" };
  }

  // Must be a linkedin.com host and a real profile path.
  const isLinkedIn = host === "linkedin.com" || host.endsWith(".linkedin.com");
  const isProfilePath = /^\/(in|pub)\/[^/\s]+/i.test(path);
  if (!isLinkedIn || !isProfilePath) return { ok: false, value: "" };

  return { ok: true, value: `https://${host}${path}` };
}
