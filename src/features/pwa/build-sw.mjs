import { createHash } from "node:crypto";
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const out = fileURLToPath(new URL("../../../out/", import.meta.url));
const template = fileURLToPath(new URL("./sw.template.js", import.meta.url));

// Large files that no exported page references (lazy report and spreadsheet libraries) are cached on first use instead.
const LAZY_LIMIT_BYTES = 150 * 1024;
// Host config files are never served as assets, so a precache request for them would fail the whole install.
const SKIP = [/^sw\.js$/, /^_headers$/, /^robots\.txt$/, /\.map$/];

async function walk(dir) {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...(await walk(path)));
    else found.push(path);
  }
  return found;
}

function urlFor(file) {
  const rel = relative(out, file).split(sep).join("/");
  if (rel === "index.html") return "/";
  if (rel.endsWith("/index.html")) return `/${rel.slice(0, -"index.html".length)}`;
  return `/${rel}`;
}

const files = (await walk(out)).sort();

const referenced = new Set();
for (const file of files) {
  if (!/\.(html|txt)$/.test(file)) continue;
  for (const match of (await readFile(file, "utf8")).matchAll(/_next\/static\/[^"'\\\s)]+/g)) referenced.add(`/${match[0]}`);
}

const entries = [];
for (const file of files) {
  const rel = relative(out, file).split(sep).join("/");
  if (SKIP.some((pattern) => pattern.test(rel))) continue;
  if (!referenced.has(urlFor(file)) && (await stat(file)).size > LAZY_LIMIT_BYTES) continue;
  const hash = createHash("sha256").update(await readFile(file)).digest("hex").slice(0, 16);
  entries.push({ url: urlFor(file), hash });
}

const revision = createHash("sha256")
  .update(entries.map((entry) => `${entry.url}:${entry.hash}`).join("\n"))
  .digest("hex")
  .slice(0, 16);

const source = (await readFile(template, "utf8"))
  .replace("__BT85_REVISION__", () => revision)
  .replace("__BT85_ENTRIES__", () => JSON.stringify(entries.map((entry) => entry.url)));

await writeFile(join(out, "sw.js"), source);
process.stdout.write(`sw.js: ${entries.length} files precached, revision ${revision}
`);
