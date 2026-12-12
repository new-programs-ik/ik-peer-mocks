"use client";

// The last safety net: shown when the app's outer frame (the root layout)
// itself fails. The framework renders this as its own document, without the
// app's styles or fonts, so everything here is self-contained and follows the
// device's light or dark setting.
const CSS = `
.ge { min-height: 100vh; display: grid; place-items: center; padding: 24px; text-align: center;
  font-family: system-ui, "Segoe UI", sans-serif; background: #ffffff; color: #0b0f14; }
.ge h1 { font-size: 24px; margin: 0 0 8px; }
.ge p { margin: 0 auto 20px; color: #4a5565; max-width: 28rem; line-height: 1.5; }
.ge button, .ge a { display: inline-block; border-radius: 6px; padding: 10px 16px; font-size: 14px;
  font-weight: 600; cursor: pointer; text-decoration: none; margin: 0 5px; }
.ge button { background: #1a6fd1; color: #ffffff; border: 0; }
.ge a { color: #0b0f14; border: 1px solid #cbd2dc; }
.ge small { display: block; margin-top: 20px; color: #66717f; }
@media (prefers-color-scheme: dark) {
  .ge { background: #0b1220; color: #e8eef6; }
  .ge p { color: #a9b6c6; }
  .ge button { background: #4da8f7; color: #04182e; }
  .ge a { color: #e8eef6; border-color: #2c3b52; }
  .ge small { color: #8a9bb0; }
}`;

export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <html lang="en">
      <body style={{ margin: 0 }}>
        <style>{CSS}</style>
        <div className="ge">
          <div>
            <h1>Something went wrong</h1>
            <p>
              IK Peer Mocks couldn&apos;t load. Nothing you saved has been lost. Try again, and if it
              keeps happening, come back in a few minutes.
            </p>
            <button type="button" onClick={() => retry()}>
              Try again
            </button>
            {/* A plain link on purpose: the app's own navigation may be what failed. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/">Back to the start</a>
            {error?.digest && <small>Reference: {error.digest}</small>}
          </div>
        </div>
      </body>
    </html>
  );
}
