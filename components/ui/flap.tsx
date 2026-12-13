"use client";

import { Fragment, useState } from "react";

// One tile of the flip board (see `.flap` in globals.css). The tile always
// shows the current digit; when the digit changes, three extra pieces play the
// flip on top of it: the old top half falls away, and the new bottom half drops
// in over the old bottom half. They are removed when the flip has landed.
// Under "reduce motion" the extra pieces are not shown, so the digit just
// changes.
export function Flap({ ch }: { ch: string }) {
  const [last, setLast] = useState(ch);
  const [from, setFrom] = useState<string | null>(null);
  // The digit changed since the last draw: remember what it was, and flip from it.
  if (ch !== last) {
    setLast(ch);
    setFrom(last);
  }

  return (
    <span className="flap">
      <span className="flap-h flap-t">
        <span>{ch}</span>
      </span>
      <span className="flap-h flap-b">
        <span>{ch}</span>
      </span>
      {from !== null && from !== ch && (
        // Keyed by the change, so a second change mid-flip starts a fresh flip.
        <Fragment key={`${from}>${ch}`}>
          <span className="flap-h flap-ob">
            <span>{from}</span>
          </span>
          <span className="flap-h flap-ft">
            <span>{from}</span>
          </span>
          <span className="flap-h flap-fb" onAnimationEnd={() => setFrom(null)}>
            <span>{ch}</span>
          </span>
        </Fragment>
      )}
    </span>
  );
}
