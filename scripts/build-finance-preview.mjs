#!/usr/bin/env node
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourcePath = path.join(root, "finance_candidate_live.html");
const outputDir = path.join(root, "dist");
const outputPath = path.join(outputDir, "index.html");
const expectedApiBase = "https://api-preview.regtechnexusai.com";
const apiBase = (process.env.FINANCE_API_BASE || "").trim();

if (apiBase !== expectedApiBase) {
  console.error("Preview build blocked: FINANCE_API_BASE must be exactly " + expectedApiBase);
  process.exit(1);
}

const source = await readFile(sourcePath, "utf8");
const needle = 'const FINANCE_API_BASE = "";';
const count = source.split(needle).length - 1;
if (count !== 1) {
  console.error("Preview build blocked: expected exactly one blank API-base constant in source.");
  process.exit(1);
}

const previewHtml = source.replace(needle, 'const FINANCE_API_BASE = "' + expectedApiBase + '";');
await mkdir(outputDir, { recursive: true });
await writeFile(outputPath, previewHtml, "utf8");
await writeFile(path.join(outputDir, "_headers"), "/*\n  X-Robots-Tag: noindex, nofollow\n  Cache-Control: no-store\n", "utf8");
  X-Robots-Tag: noindex, nofollow
  Cache-Control: no-store
", "utf8");
console.log("Built preview-only Finance Toolkit at dist/index.html");
console.log("Production source was not modified.");
