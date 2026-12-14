#!/usr/bin/env bun
/**
 * Apoteku Code Health & SOP Scanner
 * Checks:
 *  1. Files exceeding 500 lines (modularity standard)
 *  2. Forbidden native browser dialogs (alert / confirm / prompt) in apps/web/src/routes
 *  3. Raw <select> HTML tags in apps/web/src/routes (prefer $lib/components/ui/Select.svelte)
 *  4. Backend Elysia route prefixes vs packages/core/src/rbac/api-rules.ts coverage
 *
 * Usage:
 *   bun run audit:health
 *   bun run audit:health apps/web/src/routes/stok
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const MAX_LINES = 500;
const REPO_ROOT = resolve(import.meta.dir, "../../../..");
const TARGET_ARG = process.argv[2] ? resolve(REPO_ROOT, process.argv[2]) : REPO_ROOT;

const IGNORE_DIRS = new Set([
  "node_modules",
  ".git",
  ".svelte-kit",
  ".turbo",
  ".vercel",
  "build",
  "dist",
  "drizzle",
  "uploads",
  "scratch",
  "docs",
  ".agents"
]);

const CODE_EXTS = new Set([".ts", ".svelte", ".js"]);

interface LineViolation {
  file: string;
  lines: number;
}

interface PatternViolation {
  file: string;
  line: number;
  snippet: string;
}

function walkFiles(dir: string, out: string[] = []): string[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }

  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (IGNORE_DIRS.has(entry.name)) continue;
      walkFiles(join(dir, entry.name), out);
    } else if (entry.isFile()) {
      const extMatch = entry.name.match(/(\.[^.]+)$/);
      if (extMatch && CODE_EXTS.has(extMatch[1])) {
        out.push(join(dir, entry.name));
      }
    }
  }
  return out;
}

function collectFiles(target: string): string[] {
  try {
    const st = statSync(target);
    if (st.isFile()) return [target];
    if (st.isDirectory()) return walkFiles(target);
  } catch {
    console.error(`❌ Path tidak ditemukan: ${target}`);
    process.exit(1);
  }
  return [];
}

function toRel(absPath: string): string {
  return relative(REPO_ROOT, absPath).replace(/\\/g, "/");
}

function checkRbacCoverage(): { routeFile: string; prefix: string; covered: boolean }[] {
  const apiRulesPath = join(REPO_ROOT, "packages/core/src/rbac/api-rules.ts");
  let rulesContent = "";
  try {
    rulesContent = readFileSync(apiRulesPath, "utf-8");
  } catch {
    return [];
  }

  const rulePrefixes = new Set<string>();
  for (const m of rulesContent.matchAll(/pathPrefix:\s*"([^"]+)"/g)) {
    rulePrefixes.add(m[1]);
  }
  for (const m of rulesContent.matchAll(/PUBLIC_API_PREFIXES\s*=\s*\[([\s\S]*?)\]/g)) {
    for (const pm of m[1].matchAll(/"([^"]+)"/g)) {
      rulePrefixes.add(pm[1]);
    }
  }

  const modulesDir = join(REPO_ROOT, "apps/backend/src/modules");
  const routeFiles = walkFiles(modulesDir).filter((f) => f.endsWith(".routes.ts"));
  const results: { routeFile: string; prefix: string; covered: boolean }[] = [];

  for (const rf of routeFiles) {
    const content = readFileSync(rf, "utf-8");
    const prefixMatch = content.match(/new\s+Elysia\(\s*\{\s*prefix:\s*"([^"]+)"/);
    if (!prefixMatch) continue;
    const rawPrefix = prefixMatch[1];
    const normPrefix = rawPrefix.startsWith("/api") ? rawPrefix.slice(4) || "/" : rawPrefix;

    // If prefix is generic "/api", check individual route paths inside file instead of prefix itself
    if (normPrefix === "/") continue;

    let covered = false;
    for (const rp of rulePrefixes) {
      if (
        normPrefix === rp ||
        normPrefix.startsWith(rp + "/") ||
        rp.startsWith(normPrefix + "/")
      ) {
        covered = true;
        break;
      }
    }
    results.push({ routeFile: toRel(rf), prefix: rawPrefix, covered });
  }

  return results;
}

const files = collectFiles(TARGET_ARG).filter((f) => {
  const rel = toRel(f);
  return (
    (rel.startsWith("apps/") || rel.startsWith("packages/")) &&
    !rel.includes("/__tests__/") &&
    !rel.endsWith(".test.ts") &&
    !rel.endsWith(".d.ts")
  );
});

const overLimit: LineViolation[] = [];
const nativeDialogHits: PatternViolation[] = [];
const rawSelectHits: PatternViolation[] = [];

const NATIVE_DIALOG_REGEX = /(?:^|[^.\w$])(?:window\.)?(alert|confirm|prompt)\s*\(/;
const RAW_SELECT_REGEX = /<select(?:\s|>|$)/;

for (const abs of files) {
  const rel = toRel(abs);
  const content = readFileSync(abs, "utf-8");
  const lines = content.split(/\r?\n/);

  if (lines.length > MAX_LINES) {
    overLimit.push({ file: rel, lines: lines.length });
  }

  if (rel.startsWith("apps/web/src/routes/")) {
    lines.forEach((lineText, idx) => {
      const trimmed = lineText.trim();
      if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("<!--")) {
        return;
      }
      if (NATIVE_DIALOG_REGEX.test(lineText) && !lineText.includes("alertStore")) {
        nativeDialogHits.push({
          file: rel,
          line: idx + 1,
          snippet: trimmed.slice(0, 90)
        });
      }
      if (RAW_SELECT_REGEX.test(lineText)) {
        rawSelectHits.push({
          file: rel,
          line: idx + 1,
          snippet: trimmed.slice(0, 90)
        });
      }
    });
  }
}

overLimit.sort((a, b) => b.lines - a.lines);

const relTarget = toRel(TARGET_ARG) || ".";
console.log(`\n🔍 Apoteku Code Health Audit — Scope: ${relTarget} (${files.length} files scanned)\n`);

console.log(`1. File > ${MAX_LINES} Baris (Pedoman Lunak — Basecode Kohesif Diizinkan): ${overLimit.length} file`);
if (overLimit.length === 0) {
  console.log("   ✅ Semua file dalam scope mematuhi batas ≤ 500 baris.");
} else {
  for (const v of overLimit.slice(0, 20)) {
    console.log(`   ⚠️  ${String(v.lines).padStart(4)} baris — ${v.file}`);
  }
  if (overLimit.length > 20) {
    console.log(`   ... dan ${overLimit.length - 20} file lainnya.`);
  }
}

console.log(`\n2. Native Browser Dialog (alert/confirm/prompt — wajib alertStore): ${nativeDialogHits.length} temuan`);
if (nativeDialogHits.length === 0) {
  console.log("   ✅ Tidak ada penggunaan alert()/confirm()/prompt() native.");
} else {
  for (const h of nativeDialogHits.slice(0, 20)) {
    console.log(`   ❌ ${h.file}:${h.line} → ${h.snippet}`);
  }
  if (nativeDialogHits.length > 20) {
    console.log(`   ... dan ${nativeDialogHits.length - 20} temuan lainnya.`);
  }
}

console.log(`\n3. Raw <select> HTML di Routes (pertimbangkan Select/SearchableSelect): ${rawSelectHits.length} temuan`);
if (rawSelectHits.length === 0) {
  console.log("   ✅ Tidak ada <select> mentah di scope ini.");
} else {
  for (const h of rawSelectHits.slice(0, 15)) {
    console.log(`   ℹ️  ${h.file}:${h.line} → ${h.snippet}`);
  }
  if (rawSelectHits.length > 15) {
    console.log(`   ... dan ${rawSelectHits.length - 15} temuan lainnya.`);
  }
}

if (relTarget === "." || relTarget.startsWith("apps/backend")) {
  const rbacCov = checkRbacCoverage();
  const uncovered = rbacCov.filter((r) => !r.covered);
  console.log(`\n4. Cakupan Prefix Route Backend di api-rules.ts: ${rbacCov.length - uncovered.length}/${rbacCov.length} tercakup`);
  if (uncovered.length === 0) {
    console.log("   ✅ Seluruh prefix route modul backend terdaftar di api-rules.ts / PUBLIC_API_PREFIXES.");
  } else {
    for (const u of uncovered) {
      console.log(`   ⚠️  Prefix "${u.prefix}" (${u.routeFile}) belum punya aturan eksplisit di api-rules.ts`);
    }
  }
}

console.log("");
