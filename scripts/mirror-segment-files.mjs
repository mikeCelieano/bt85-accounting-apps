import { copyFile, readdir } from "node:fs/promises";
import path from "node:path";

// The static export writes segment prefetch files as nested folders, but the client router
// requests them under a dotted name (`__next.<seg>.<route>.__PAGE__.txt`). Mirror each file
// so prefetches resolve on plain static hosting.

const outDir = path.resolve(process.argv[2] ?? "out");

async function filesUnder(dir, prefix = []) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const parts = [...prefix, entry.name];
    if (entry.isDirectory()) files.push(...(await filesUnder(path.join(dir, entry.name), parts)));
    else files.push(parts);
  }
  return files;
}

async function segmentRoots(dir) {
  const roots = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === "_next") continue;
    const full = path.join(dir, entry.name);
    if (entry.name.startsWith("__next.")) roots.push(full);
    else roots.push(...(await segmentRoots(full)));
  }
  return roots;
}

let copied = 0;
for (const root of await segmentRoots(outDir)) {
  const parent = path.dirname(root);
  for (const parts of await filesUnder(root)) {
    const target = path.join(parent, [path.basename(root), ...parts].join("."));
    await copyFile(path.join(root, ...parts), target);
    copied += 1;
  }
}
process.stdout.write(`Mirrored ${copied} segment files.
`);
