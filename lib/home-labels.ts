// Small pieces of wording on Home that depend on a count. Pure, so they can be
// checked: scripts/checks/home-labels.check.mts.

// The headline when no mock is booked. Nobody has a "next" mock before their
// first one, and the "Your first mock" list sits right under it.
export function lineUpLabel(mocksDone: number): { eyebrow: string; title: string } {
  return mocksDone > 0
    ? { eyebrow: "Ready for the next rep", title: "Line up your next mock" }
    : { eyebrow: "Rep one", title: "Line up your first mock" };
}

// "1 open request", "3 open requests"; with none to join, no number at all.
export function openRequestsLabel(n: number): string {
  return n > 0 ? `${n} open request${n === 1 ? "" : "s"}` : "open requests";
}

// The button that leads to Browse.
export function browseLabel(n: number): string {
  return `Browse ${openRequestsLabel(n)}`;
}
