import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

// While an invitation is waiting for someone's answer, the database lets them
// read the request it is about (the invitation card shows its details). So a
// list of "my requests" has to say whose: without it, the inviter's request
// turned up under the invited person's own My Requests, and counted towards
// their limit of three. Every read of requests in the learner's app must name
// the owner (requester_id) or one request (id).
const ROOT = fileURLToPath(new URL("../..", import.meta.url));

function files(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) files(p, out);
    else if (/\.(ts|tsx)$/.test(p) && !/[\\/]admin[\\/]/.test(p)) out.push(p);
  }
  return out;
}

// The .method(...) calls that follow position `i`, brackets inside them included.
function chainFrom(src: string, i: number): string {
  const start = i;
  for (;;) {
    const m = /^\s*\.\w+\(/.exec(src.slice(i, i + 200));
    if (!m) return src.slice(start, i);
    i += m[0].length;
    for (let depth = 1; depth > 0 && i < src.length; i++) {
      if (src[i] === "(") depth++;
      else if (src[i] === ")") depth--;
    }
  }
}

let reads = 0;
const loose: string[] = [];
for (const file of [...files(join(ROOT, "app")), ...files(join(ROOT, "lib"))]) {
  // Comment lines may sit between two calls of a chain; blank them out.
  const src = readFileSync(file, "utf8").replace(/\r\n/g, "\n").replace(/^[ \t]*\/\/.*$/gm, "");
  for (const m of src.matchAll(/\.from\("request"\)/g)) {
    const chain = chainFrom(src, m.index + m[0].length);
    if (!/^\s*\.select\(/.test(chain)) continue; // an insert, update or delete
    reads++;
    if (!/\.(eq|in)\("(requester_id|id)"/.test(chain)) {
      loose.push(`${relative(ROOT, file).replace(/\\/g, "/")}:${src.slice(0, m.index).split("\n").length}`);
    }
  }
}
assert.ok(reads >= 8, `expected to find the app's reads of requests, found ${reads}`);
assert.deepEqual(loose, [], `these read every request the person may see, not just their own:\n${loose.join("\n")}`);

console.log("own-requests checks passed");
