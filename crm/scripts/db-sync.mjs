// Schema sync run at startup on Railway.
// `prisma db push` refuses to add a unique constraint without --accept-data-loss, even though
// adding one can never delete data (it simply fails if duplicates exist). This script accepts
// that single kind of warning and still stops on anything else (dropped columns, type changes…).
import { spawnSync } from "node:child_process";

const push = (extra = []) =>
  spawnSync("npx", ["prisma", "db", "push", "--skip-generate", ...extra], { encoding: "utf8", env: process.env });

const first = push();
process.stdout.write(first.stdout ?? "");
process.stderr.write(first.stderr ?? "");
if (first.status === 0) process.exit(0);

const output = `${first.stdout}\n${first.stderr}`;
const warnings = output.split("\n").map((l) => l.trim()).filter((l) => l.startsWith("•"));
const onlyUniqueConstraints =
  output.includes("--accept-data-loss") &&
  warnings.length > 0 &&
  warnings.every((w) => /^• A unique constraint covering the columns `\[[\w, ]+\]` on the table `\w+` will be added\./.test(w));

if (!onlyUniqueConstraints) {
  console.error("[db-sync] Schema change needs a manual decision: deployment stopped.");
  process.exit(first.status ?? 1);
}

console.log("[db-sync] Only new unique constraints: applying them.");
const second = push(["--accept-data-loss"]);
process.stdout.write(second.stdout ?? "");
process.stderr.write(second.stderr ?? "");
process.exit(second.status ?? 1);
