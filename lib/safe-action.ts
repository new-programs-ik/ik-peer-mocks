// Calling the server from a button, safely. Client-safe; the only import is
// another import-free module, so node-run checks can load this file.
import { SUSPENDED_MESSAGE } from "./consent-redirect.ts";

// Shown when the call itself never got an answer: no connection, a server
// error, or a new version of the site replacing the page's code mid-click.
export const CONNECTION_MESSAGE = "Couldn't reach the server. Check your connection and try again.";

// Runs a server action and hands back its result, or `null` when the call
// itself failed. It never throws: a rejected call used to stop the click
// handler halfway and leave the button on "Working…" until a reload.
export async function tryAction<T>(call: () => Promise<T>): Promise<T | null> {
  try {
    return await call();
  } catch (err) {
    console.error("[action] the call did not complete:", err);
    return null;
  }
}

// The one sentence to show when an action did not go through:
//   * no answer at all            -> the connection message
//   * the account is suspended    -> the suspension notice
//   * a reason this screen knows  -> the screen's own words (`known`)
//   * anything else               -> the screen's `fallback`
// The server's own error text is never used, even if a result carries one.
export function actionMessage(
  res: { reason?: string } | null | undefined,
  known: Record<string, string>,
  fallback: string,
): string {
  if (!res) return CONNECTION_MESSAGE;
  if (res.reason === "account_suspended") return SUSPENDED_MESSAGE;
  return (res.reason && known[res.reason]) || fallback;
}
