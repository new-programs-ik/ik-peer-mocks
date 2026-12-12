import assert from "node:assert/strict";

// The site address used in email buttons and calendar events (lib/app-url.ts).
const { appUrl } = await import(new URL("../../lib/app-url.ts", import.meta.url).href);

// A trailing slash in the setting must not leave a double slash in links.
process.env.APP_URL = "https://x.app/";
assert.equal(appUrl(), "https://x.app");
process.env.APP_URL = "https://x.app///";
assert.equal(appUrl(), "https://x.app");
process.env.APP_URL = "https://x.app";
assert.equal(appUrl(), "https://x.app");
delete process.env.APP_URL;
assert.equal(appUrl(), "https://ik-peer-mocks.vercel.app");

console.log("app-url checks passed");
