// `node fitness/stills.ts` renders the showcase stills from its committed files and compares them
// with fitness/stills/<platform>/: macOS and Linux draw text differently, so each has its own.
// `--update` writes new baselines after a change to the picture you meant. A failed check on CI
// copies its stills to $STILLS_OUT, the source of the Linux baselines.
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { platform, tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { repoFiles, ROOT } from "./repo.ts";

const VIDEO = "showcase";
const BASELINES = join(ROOT, "fitness/stills", platform());
const SHOWN = `fitness/stills/${platform()}/`;
const BUDGET_SECONDS = 30;
// Peak signal-to-noise of the grey 480x270 frames. Two renders score about 60, one changed letter
// about 42, so anything under 50 is a real change.
const MIN_PSNR = 50;

const update = process.argv.includes("--update");
const library = mkdtempSync(join(tmpdir(), "sketchcast-stills-"));

for (const file of repoFiles(`videos/${VIDEO}`)) {
  const target = join(library, file.slice("videos/".length));
  mkdirSync(dirname(target), { recursive: true });
  cpSync(join(ROOT, file), target);
}

const started = performance.now();
const run = spawnSync("node", ["packages/core/src/cli.ts", VIDEO, "stills"], {
  cwd: ROOT,
  env: { ...process.env, SKETCHCAST_VIDEOS: library },
  encoding: "utf8",
});
const seconds = (performance.now() - started) / 1000;
if (run.status !== 0) {
  console.error(run.stdout, run.stderr);
  console.error(`\nStills of ${VIDEO} failed to render.`);
  process.exit(1);
}

const stillsDir = join(library, VIDEO, "out/stills");
const stills = readdirSync(stillsDir).filter((file) => file.endsWith(".png"));

const ffmpeg = (...args: string[]) =>
  execFileSync("ffmpeg", ["-v", "info", "-nostdin", ...args], { encoding: "utf8", stdio: "pipe" });

// A baseline and the still it is compared with are scaled by the same command. Scaling inside the
// comparison takes another path through ffmpeg, which on Linux alone costs a few points of PSNR.
const scaledDir = join(library, "scaled");
mkdirSync(scaledDir, { recursive: true });
for (const still of stills) {
  ffmpeg("-i", join(stillsDir, still), "-vf", "scale=480:270", join(scaledDir, still));
}

if (update) {
  rmSync(BASELINES, { recursive: true, force: true });
  cpSync(scaledDir, BASELINES, { recursive: true });
  console.log(`Wrote ${stills.length} baselines to ${SHOWN} (${seconds.toFixed(1)} s).`);
  rmSync(library, { recursive: true, force: true });
  process.exit(0);
}

const psnrOf = (baseline: string, still: string) => {
  const result = spawnSync(
    "ffmpeg",
    [
      "-nostdin",
      "-i",
      baseline,
      "-i",
      still,
      "-lavfi",
      "[0]format=gray[a];[1]format=gray[b];[a][b]psnr",
      "-f",
      "null",
      "-",
    ],
    { encoding: "utf8" },
  );
  const average = /average:(\S+)/.exec(result.stderr)?.[1];
  return average === "inf" ? Infinity : Number(average);
};

const baselines = existsSync(BASELINES)
  ? readdirSync(BASELINES).filter((file) => file.endsWith(".png"))
  : [];
const problems: string[] = [];
if (baselines.join() !== stills.join()) {
  problems.push(`stills ${stills.join(", ")} do not match baselines ${baselines.join(", ")}`);
}
for (const still of stills.filter((file) => baselines.includes(file))) {
  const psnr = psnrOf(join(BASELINES, still), join(scaledDir, still));
  if (!(psnr >= MIN_PSNR)) {
    problems.push(`${still} looks different (PSNR ${psnr.toFixed(1)} < ${MIN_PSNR})`);
  }
}
if (seconds > BUDGET_SECONDS) {
  problems.push(`stills took ${seconds.toFixed(1)} s, over the budget of ${BUDGET_SECONDS} s`);
}

if (problems.length) {
  const out = process.env.STILLS_OUT;
  if (out) {
    cpSync(scaledDir, out, { recursive: true });
  }
  console.error(`\nThe ${VIDEO} stills changed:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  console.error(`\nNew stills: ${stillsDir}\nBaselines:  ${BASELINES}`);
  console.error(
    `If the change is meant, run \`pnpm fitness:stills --update\` and commit ${SHOWN}.`,
  );
  process.exit(1);
}
rmSync(library, { recursive: true, force: true });
console.log(
  `Stills ok: ${stills.length} match ${SHOWN}, ${seconds.toFixed(1)} s of ${BUDGET_SECONDS} s.`,
);
