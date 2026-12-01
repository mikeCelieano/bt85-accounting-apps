// Writes out/_headers after `next build`: public/_headers plus a Content-Security-Policy for every exported page.
// The pages carry inline bootstrap scripts, so each page's policy lists the hashes of exactly its own inline scripts.
// Usage: node scripts/build-headers.ts
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const devDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(devDir, "out");
const MAX_LINE = 2000;

function fatal(message: string): never {
  console.error(message);
  process.exit(1);
}

function readEnvValue(name: string): string | undefined {
  if (process.env[name]) return process.env[name];
  // Same lookup order `next build` uses, so the policy names the origin the bundle was built with.
  for (const file of [".env.production.local", ".env.local", ".env.production", ".env"]) {
    const path = join(devDir, file);
    if (!existsSync(path)) continue;
    for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
      const match = new RegExp(`^\\s*${name}\\s*=\\s*(.*)$`).exec(line);
      if (match) return match[1].trim().replace(/^(['"])(.*)\1$/, "$2");
    }
  }
  return undefined;
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}

function inlineScriptHashes(html: string): string[] {
  const hashes = new Set<string>();
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    const attributes = match[1];
    const body = match[2];
    if (/\bsrc\s*=/.test(attributes) || body.trim() === "") continue;
    const type = /\btype\s*=\s*["']?([^"'\s>]+)/.exec(attributes)?.[1];
    if (type && type !== "module" && type !== "text/javascript") continue;
    hashes.add(createHash("sha256").update(body).digest("base64"));
  }
  return [...hashes];
}

const supabaseUrl = readEnvValue("NEXT_PUBLIC_SUPABASE_URL");
if (!supabaseUrl) fatal("NEXT_PUBLIC_SUPABASE_URL is not set, so the connect-src origin is unknown.");
const supabaseOrigin = new URL(supabaseUrl).origin;

function policy(hashes: string[]): string {
  const scripts = ["'self'", ...hashes.map((hash) => `'sha256-${hash}'`), "'wasm-unsafe-eval'"].join(" ");
  return [
    "default-src 'self'",
    `script-src ${scripts}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self' data: ${supabaseOrigin}`,
    "manifest-src 'self'",
    "worker-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");
}

function routeOf(file: string): string | null {
  const rel = relative(outDir, file).split(sep).join("/");
  if (rel === "404.html") return "/404.html";
  if (rel.startsWith("404/") || rel.startsWith("_not-found/")) return null;
  if (rel === "index.html") return "/";
  return rel.endsWith("/index.html") ? `/${rel.slice(0, -"index.html".length)}` : null;
}

if (!existsSync(outDir)) fatal("out/ does not exist. Run `npm run build` first.");
const base = readFileSync(join(devDir, "public", "_headers"), "utf8").trimEnd();

const pages = walk(outDir)
  .filter((file) => file.endsWith(".html"))
  .flatMap((file) => {
    const route = routeOf(file);
    return route ? [{ route, hashes: inlineScriptHashes(readFileSync(file, "utf8")) }] : [];
  })
  .sort((a, b) => a.route.localeCompare(b.route));

if (!pages.some((page) => page.route === "/404.html")) fatal("out/404.html is missing.");

const blocks = [base];
for (const page of pages) {
  blocks.push(`${page.route}\n  Content-Security-Policy: ${policy(page.hashes)}\n  Cache-Control: no-cache`);
}

const output = `${blocks.join("\n\n")}\n`;
const longest = Math.max(...output.split("\n").map((line) => line.length));
if (longest > MAX_LINE) fatal(`A header line is ${longest} characters; Cloudflare allows ${MAX_LINE}.`);
if (blocks.length > 100) fatal("Cloudflare allows at most 100 header rules.");

writeFileSync(join(outDir, "_headers"), output);
process.stdout.write(`out/_headers: ${pages.length} pages, longest line ${longest} characters, connect-src ${supabaseOrigin}
`);
