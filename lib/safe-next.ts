// Where a "?next=" link may send someone (after sign-in or consent). Only a
// path on this site is allowed ("/request/new"), never another website
// ("//evil.com", "https://…", "@evil.com"), so the link can't be used to bounce
// people off-site. Plain path characters only (no spaces, tabs or backslashes).
// Client- and server-safe; no imports.
const SAFE_NEXT = /^\/(?!\/)[A-Za-z0-9\-._~/?=&%]*$/;

export function safeNextPath(next: string | null | undefined, fallback: string): string {
  return next && SAFE_NEXT.test(next) ? next : fallback;
}
