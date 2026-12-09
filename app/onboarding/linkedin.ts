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

// A comparison key for "is this the same LinkedIn profile?". Ignores protocol,
// www / country subdomains, letter case, trailing slashes, query strings, and
// anything after the handle (e.g. /in/jane-doe/en). Legacy /pub/ URLs keep their
// whole path, since the part after the name is what tells two people apart.
// Returns null for anything that isn't a profile URL.
export function linkedInKey(raw: string | null | undefined): string | null {
  const n = normalizeLinkedIn(raw);
  if (!n.ok) return null;
  const path = n.value.replace(/^https:\/\/[^/]+/, "");
  const decode = (s: string) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  };
  const inMatch = /^\/in\/([^/]+)/i.exec(path);
  if (inMatch) return `in/${decode(inMatch[1]).toLowerCase()}`;
  return decode(path.slice(1)).toLowerCase(); // pub/…
}

// The bit of a LinkedIn URL a database search can look for (the handle, or the
// pub path), so we only fetch likely matches before comparing keys exactly.
export function linkedInSearchFragment(key: string): string {
  return key.startsWith("in/") ? key.slice(3) : key;
}
