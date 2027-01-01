#!/usr/bin/env bun
/**
 * Release Helper: Push `develop` -> Merge ke `main` -> Push `origin/main` (Auto-Deploy VPS) -> Kembali ke `develop`.
 *
 * Pemakaian:
 *   bun run release                 # Jalankan unit test + typecheck, lalu push develop & merge ke main
 *   bun run release -- --skip-checks # Lewati test/typecheck lokal (langsung push & merge)
 *   bun run release -- --dry-run     # Simulasi pengecekan tanpa melakukan merge/push
 */

const args = new Set(process.argv.slice(2));
const skipChecks = args.has("--skip-checks");
const dryRun = args.has("--dry-run");

function run(cmd: string[], opts: { allowFail?: boolean; capture?: boolean } = {}) {
  const proc = Bun.spawnSync(cmd, {
    stdout: opts.capture ? "pipe" : "inherit",
    stderr: opts.capture ? "pipe" : "inherit",
    stdin: "inherit"
  });
  const stdout = opts.capture ? new TextDecoder().decode(proc.stdout).trim() : "";
  const stderr = opts.capture ? new TextDecoder().decode(proc.stderr).trim() : "";
  if (proc.exitCode !== 0 && !opts.allowFail) {
    throw new Error(`Command gagal (${proc.exitCode}): ${cmd.join(" ")}${stderr ? `\n${stderr}` : ""}`);
  }
  return { exitCode: proc.exitCode, stdout, stderr };
}

function main() {
  const currentBranch = run(["git", "branch", "--show-current"], { capture: true }).stdout;
  if (currentBranch !== "develop") {
    console.error(`❌ Saat ini berada di branch "${currentBranch}". Pindah ke branch "develop" dulu (git checkout develop).`);
    process.exit(1);
  }

  const dirty = run(["git", "status", "--porcelain"], { capture: true }).stdout;
  if (dirty) {
    console.error("❌ Masih ada perubahan yang belum di-commit di working tree:");
    console.error(dirty);
    console.error('\nSilakan commit dulu (mis. `git add -A && git commit -m "..."`) sebelum menjalankan `bun run release`.');
    process.exit(1);
  }

  if (!skipChecks) {
    console.log("🔍 [1/5] Menjalankan unit test (core & web)...");
    run(["bun", "test", "packages/core", "apps/web"]);

    console.log("🔍 [2/5] Menjalankan monorepo typecheck...");
    run(["bun", "x", "turbo", "run", "check"]);
  } else {
    console.log("⏭️  [1-2/5] Melewati pengecekan lokal (--skip-checks).");
  }

  if (dryRun) {
    console.log("✅ [DRY RUN] Validasi selesai. Tidak ada push/merge yang dilakukan.");
    return;
  }

  let switchedToMain = false;
  try {
    console.log("🚀 [3/5] Push branch develop ke origin/develop...");
    run(["git", "push", "origin", "develop"]);

    console.log("🔀 [4/5] Sync main & merge develop -> main...");
    run(["git", "fetch", "origin", "main"]);
    run(["git", "checkout", "-B", "main", "origin/main"]);
    switchedToMain = true;
    run(["git", "merge", "--no-edit", "develop"]);

    console.log("🚀 [5/5] Push main ke origin/main (memicu GitHub Actions Auto-Deploy ke VPS)...");
    run(["git", "push", "origin", "main"]);

    const headSha = run(["git", "rev-parse", "--short", "HEAD"], { capture: true }).stdout;
    console.log(`\n✅ Selesai! Commit ${headSha} sudah di-push ke origin/main.`);
    console.log("   Pantau proses auto-deploy VPS di tab Actions GitHub (~3–5 menit).");
  } finally {
    if (switchedToMain) {
      console.log("↩️  Kembali ke branch develop...");
      run(["git", "checkout", "develop"], { allowFail: true });
    }
  }
}

try {
  main();
} catch (err: any) {
  console.error(`\n❌ Release dibatalkan: ${err?.message || err}`);
  process.exit(1);
}
