// Each case owns the same scenario ports, so run them sequentially in fresh processes.
import { spawnSync } from "node:child_process";

for (const [name, file, ...args] of [
  ["history", "run.ts"],
  ["redo", "run.ts", "redo"],
  ["autosave", "autosave.ts"],
  ["canvas", "canvas.ts"],
  ["two-tabs", "run.ts"],
] as const) {
  console.log(`\nBombadil: ${name}`);
  const result = spawnSync(process.execPath, [file, ...args], {
    cwd: import.meta.dirname,
    stdio: "inherit",
    env: { ...process.env, BOMBADIL_TWO_TABS: name === "two-tabs" ? "1" : "0" },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = result.status ?? 1;
}
