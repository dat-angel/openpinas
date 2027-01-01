#!/usr/bin/env node
/**
 * Regenerate public/llms-full.txt with concise inlined summaries.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const BASE = (
  process.env.OPENPINAS_CANONICAL_URL || "https://www.openpinas.dev"
).replace(/\/$/, "");

const dynasty = JSON.parse(
  fs.readFileSync(
    path.join(ROOT, "philippine-political-dynasties-network-2025.json"),
    "utf8"
  )
);
const network = dynasty.philippine_political_dynasties_network;
const meta = network.metadata;
const dynasties = network.nodes.dynasties;

const manifest = JSON.parse(
  fs.readFileSync(path.join(ROOT, "weekly-reviews/data/manifest.json"), "utf8")
);
const latest = manifest.reviews[0];
const week = JSON.parse(
  fs.readFileSync(
    path.join(ROOT, `weekly-reviews/data/${latest.weekEnding}.json`),
    "utf8"
  )
);

const lines = [];
lines.push("# OpenPinas (full context)");
lines.push("");
lines.push(
  "> Extended machine-readable summary. Canonical site: " + BASE + ". Source repo: https://github.com/dat-angel/openpinas"
);
lines.push("");
lines.push("## Dynasty dataset (" + meta.total_dynasties + " families)");
lines.push("");
lines.push(
  "Version " +
    meta.version +
    ", last updated " +
    meta.last_updated +
    ". " +
    meta.total_members_tracked +
    " key members tracked in the published graph."
);
lines.push("");

for (const d of dynasties.sort((a, b) => a.name.localeCompare(b.name))) {
  const area = (d.geographic_control?.primary_areas ?? d.geographic_control?.areas ?? [])
    .slice(0, 3)
    .join(", ");
  const members = (d.key_members ?? []).length;
  const est = d.established_year ? ` est. ${d.established_year}` : "";
  lines.push(
    `- **${d.name}** (\`${d.id}\`)${est}: ${members} named members` +
      (area ? `; areas include ${area}` : "")
  );
}

lines.push("");
lines.push("## Latest weekly review (" + week.weekLabel + ")");
lines.push("");
for (const section of week.eventSections ?? []) {
  lines.push("### " + section.title);
  for (const art of section.articles ?? []) {
    lines.push("- **" + art.headline + "** (" + (art.timeDisplay ?? "") + ")");
    const plain = (art.descriptionHtml ?? "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (plain) lines.push("  " + plain.slice(0, 400) + (plain.length > 400 ? "…" : ""));
  }
  lines.push("");
}

const out = path.join(ROOT, "public", "llms-full.txt");
fs.writeFileSync(out, lines.join("\n") + "\n", "utf8");
const size = fs.statSync(out).size;
console.log(`Wrote ${out} (${size} bytes)`);
if (size > 500 * 1024) {
  console.warn("Warning: llms-full.txt exceeds 500 KB");
  process.exit(1);
}