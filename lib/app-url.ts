// The site's own address, for links in emails, calendar events and admin pages
// (server-side). It never ends in a slash, so `${appUrl()}/path` always has
// exactly one, whatever the APP_URL setting looks like.
export function appUrl(): string {
  return (process.env.APP_URL || "https://ik-peer-mocks.vercel.app").replace(/\/+$/, "");
}
