// My Mocks: which tab to open, and which tab a mock's page leads back to.
// Pure rules (no I/O).

export const MOCKS_TABS = ["invitations", "upcoming", "past"] as const;
export type MocksTab = (typeof MOCKS_TABS)[number];

// The tab named in the link, if it is one of ours.
export function parseMocksTab(tab: string | null | undefined): MocksTab | null {
  return (MOCKS_TABS as readonly string[]).includes(tab ?? "") ? (tab as MocksTab) : null;
}

// With no tab in the link, open the first one where something is waiting for
// the person: an invitation or raised hand, then a booked mock that needs an
// answer (reconfirm, or a new time their partner proposed), then a scorecard
// still to write. With nothing waiting, show their booked mocks if there are
// any; otherwise Invitations, whose empty state says how to get started.
export function defaultMocksTab(c: {
  invitations: number;
  toAnswer: number;
  upcoming: number;
  scorecardsOwed: number;
}): MocksTab {
  if (c.invitations > 0) return "invitations";
  if (c.toAnswer > 0) return "upcoming";
  if (c.scorecardsOwed > 0) return "past";
  if (c.upcoming > 0) return "upcoming";
  return "invitations";
}

// The tab a mock is listed on, for the "Back to My Mocks" link on its page.
export function tabForMockStatus(status: string | null | undefined): MocksTab {
  return status === "completed" || status === "cancelled" || status === "no_show" ? "past" : "upcoming";
}
