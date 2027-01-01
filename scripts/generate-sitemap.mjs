#!/usr/bin/env node
/**
 * Generate public/sitemap.xml from published routes and served data files.
 * Run: node scripts/generate-sitemap.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");

/** Production host (apex redirects to www on Vercel). */
const CANONICAL_BASE = (
  process.env.OPENPINAS_CANONICAL_URL || "https://www.openpinas.dev"
).replace(/\/$/, "");

const IGNORE_DIRS = new Set([
  ".git",
  "node_modules",
  ".next",
  "out",
  "app",
  "scripts",
  "Skills",
  "content",
]);

const HTML_SKIP = new Set([
  "weekly-reviews/weekly-review-template.html",
  "monthly-reviews/monthly-review-template.html",
  "index.html", // home is served at /
]);

/** Routes not discovered by walking *.html */
const EXTRA_PAGE_PATHS = [
  "/",
  "/special-reports/pax-silica",
  "/visualizations/index.html",
];

/** JSON served from public/ after sync (verified post-build) */
const SERVED_DATA_PATHS = [
  "/business-connections-2025.json",
  "/elite-schools-influence-2025.json",
  "/philippine-political-dynasties-network-2025.json",
  "/philippine-startup-ecosystem-2025.json",
  "/pogo-corruption-cases-2025.json",
  "/regional-data.json",
  "/data/airport-passenger-summary.json",
  "/data/php-usd-daily-2026.json",
  "/data/php-usd-weekly-2025.json",
  "/dynasty-map/philippine-political-dynasties-network-2025.json",
  "/dynasty-map/philippines-2026-timeline.json",
];

function gitLastMod(relPath) {
  try {
    const out = execSync(`git log -1 --format=%cs -- "${relPath}"`, {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return out || new Date().toISOString().slice(0, 10);
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

async function collectHtmlFiles() {
  const out = [];
  async function walk(dir) {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (IGNORE_DIRS.has(entry.name)) continue;
        await walk(path.join(dir, entry.name));
        continue;
      }
      if (!entry.name.endsWith(".html")) continue;
      const abs = path.join(dir, entry.name);
      const rel = path.relative(ROOT, abs).replaceAll("\\", "/");
      if (HTML_SKIP.has(rel)) continue;
      out.push(rel);
    }
  }
  await walk(ROOT);
  return out.sort();
}

function htmlToUrlPath(rel) {
  if (rel === "index.html") return "/";
  return "/" + rel;
}

function weeklyReviewsFromManifest() {
  const manifestPath = path.join(ROOT, "weekly-reviews", "data", "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  return (manifest.reviews ?? []).map(
    (r) => `/weekly-reviews/weekly-review-${r.weekEnding}.html`
  );
}

function assertRepoFiles(entries) {
  const errors = [];
  for (const { repoPath, urlPath } of entries) {
    if (!repoPath) continue;
    const abs = path.join(ROOT, repoPath);
    if (!fs.existsSync(abs)) {
      errors.push(`Missing repo file for ${urlPath}: ${repoPath}`);
    }
  }
  if (errors.length) {
    throw new Error(errors.join("\n"));
  }
}

function buildEntries() {
  const htmlFiles = collectHtmlFiles();
  return htmlFiles.then((files) => {
    const urlToRepo = new Map();

    for (const p of EXTRA_PAGE_PATHS) {
      urlToRepo.set(p, p === "/" ? "app/page.js" : null);
    }

    for (const rel of files) {
      const urlPath = htmlToUrlPath(rel);
      if (urlPath === "/" && urlToRepo.has("/")) continue;
      urlToRepo.set(urlPath, rel);
    }

    for (const urlPath of weeklyReviewsFromManifest()) {
      if (!urlToRepo.has(urlPath)) {
        const week = urlPath.match(/(\d{4}-\d{2}-\d{2})/)?.[1];
        const jsonPath = week ? `weekly-reviews/data/${week}.json` : null;
        urlToRepo.set(urlPath, jsonPath);
      }
    }

    for (const dataPath of SERVED_DATA_PATHS) {
      const repoPath = dataPath.startsWith("/data/")
        ? dataPath.slice(1)
        : dataPath.startsWith("/dynasty-map/")
          ? "public" + dataPath
          : dataPath.slice(1);
      urlToRepo.set(dataPath, repoPath);
    }

    const entries = [...urlToRepo.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([urlPath, repoPath]) => ({
        urlPath,
        repoPath,
        lastmod: gitLastMod(repoPath || "package.json"),
      }));

    assertRepoFiles(entries);
    return entries;
  });
}

function renderXml(entries) {
  const urls = entries
    .map(
      ({ urlPath, lastmod }) =>
        `  <url>\n    <loc>${CANONICAL_BASE}${urlPath}</loc>\n    <lastmod>${lastmod}</lastmod>\n  </url>`
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

async function main() {
  const entries = await buildEntries();
  const xml = renderXml(entries);
  const dest = path.join(ROOT, "public", "sitemap.xml");
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, xml, "utf8");
  console.log(`Wrote ${dest} (${entries.length} URLs, canonical ${CANONICAL_BASE})`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});