// pnpm video schema  |  pnpm video <name> [check|voice|build|stills|snapshot|render|publish|reference|capture]
import { startMotion } from "./motion.node.ts";
import { advise } from "./advice.ts";
import { capture } from "./capture.ts";
import { describeCatalog } from "./catalog.ts";
import { publish } from "./publish.ts";
import { measureReference } from "./reference.ts";
import { makeShort, renderShortOnly, shortStills } from "./short.ts";
import { makeThumbnail } from "./thumbnail.ts";
import { paceOf } from "./theme.ts";
import { folderFiles } from "./files.node.ts";
import { plan } from "./timeline.ts";
import {
  buildVideo,
  checkVideo,
  dirOf,
  lengthOf,
  linesOf,
  loadVideo,
  renderVideo,
  scenesOf,
  snapshotVideo,
  verifyVoice,
} from "./pipeline.ts";
import { voiceClips, voiceOf } from "./voice.ts";

const COMMANDS = [
  "motion",
  "check",
  "voice",
  "build",
  "stills",
  "snapshot",
  "render",
  "publish",
  "thumbnail",
  "short",
  "reference",
  "capture",
];
const [name, command = "build", ...flags] = process.argv.slice(2);
// The catalogue belongs to no video: it is what a script can contain.
if (name === "schema") {
  console.log(describeCatalog());
  process.exit(0);
}
if (!name || !COMMANDS.includes(command)) {
  console.error(`Usage: pnpm video schema
       pnpm video <name> [${COMMANDS.join("|")}]

  schema    every scene type, block and move with a working example (read this before writing a script)
  motion    create a new TypeScript animation project in an unused directory
  check     validate videos/<name>/script.json against the format rules (fast, no voice)
  voice     generate the AI voice for sentences that have none; --verify checks what Whisper heard in every clip
  build     check, voice, write the HyperFrames project and run its checks
  stills    one frame per scene in videos/<name>/out/stills/, without making any voice (fast)
  snapshot  build with the voice, then save one frame per scene
  render    build, then render videos/<name>/out/<name>.mp4
  publish   subtitles and chapters for YouTube, in videos/<name>/out/
  thumbnail videos/<name>/out/thumbnail.png at 1280 x 720, from "thumbnail" in the script
  capture <url> <file> [--focus <css> | --text <words>]  a 1600 x 900 dark screenshot in videos/<name>/shots/, with the focus measured on the page
  reference <address>  measure a YouTube video for research: its pace and cuts go to reference.md and reference.json, its transcript and frames to reference/
  short     a vertical 9:16 video, laid out again for that shape, with captions; --part 2 makes only part 2, --stills only frames`);
  process.exit(1);
}

if (command === "motion") {
  try {
    const file = startMotion(dirOf("."), name);
    console.log(
      "Created " + file + "\nRun node " + JSON.stringify(file) + " --apply to write script.json.",
    );
  } catch (error) {
    console.error(
      "Could not start motion project. Choose a new folder. " + (error as Error).message,
    );
    process.exit(1);
  }
  process.exit(0);
}

// A reference is measured before there is a script worth checking.
if (command === "reference") {
  const address = flags[0];
  if (!address) {
    console.error("Usage: pnpm video <name> reference <address of a YouTube video>");
    process.exit(1);
  }
  const reference = measureReference(dirOf(name), address);
  console.log(
    `Reference: "${reference.title}" by ${reference.channel}
  ${reference.wordsPerMinute} words a minute, a hard cut every ${reference.secondsPerCut} s (${reference.hardCuts} in ${reference.seconds} s)
  videos/${name}/reference.md contains the measurements; the transcript and the frames are in videos/${name}/reference/`,
  );
  process.exit(0);
}

// A screenshot is taken while the script is still being written.
if (command === "capture") {
  const [url, file] = flags;
  const option = (flag: string) =>
    flags.includes(flag) ? flags[flags.indexOf(flag) + 1] : undefined;
  const selector = option("--focus");
  const text = option("--text");
  if (!url || !file || url.startsWith("--") || file.startsWith("--")) {
    console.error(
      "Usage: pnpm video <name> capture <url> <file> [--focus <css selector> | --text <exact words>]",
    );
    process.exit(1);
  }
  try {
    const shot = capture(
      dirOf(name),
      url,
      file,
      selector ? { selector } : text ? { text } : undefined,
    );
    const image = `shots/${shot.file.split("/shots/")[1]}`;
    console.log(`Screenshot: ${shot.file}
Paste into the scene:
  "image": "${image}"${shot.focus ? `,\n  "focus": ${JSON.stringify(shot.focus)}` : ""}`);
  } catch (error) {
    console.error(`\nNo screenshot:\n  - ${(error as Error).message.split("\n")[0]}\n`);
    process.exit(1);
  }
  process.exit(0);
}

function fail(title: string, problems: string[]): never {
  console.error(`\n${title}\n${problems.map((p) => `  - ${p}`).join("\n")}\n`);
  process.exit(1);
}

// 1. The script has to follow the format before anything slow runs.
const video = loadVideo(name);
const problems = checkVideo(video, folderFiles(dirOf(name)));
if (problems.length) {
  fail(`videos/${name}/script.json breaks ${problems.length} rule(s):`, problems);
}
const lines = linesOf(video);
console.log(
  `Script ok: ${video.parts.length} parts, ${scenesOf(video).length} scenes, ${lines.length} sentences.`,
);
// The critic speaks after the rules pass. Its advice never stops a build.
const advice = advise(video);
if (advice.length) {
  console.log(`\nAdvice from the critic:\n${advice.map((a) => `  - ${a}`).join("\n")}\n`);
}
if (command === "check") {
  process.exit(0);
}

if (command === "thumbnail") {
  console.log(`Thumbnail: ${await makeThumbnail(name, video)}`);
  process.exit(0);
}
if (command === "short" && video.format === "full") {
  fail("No Short:", ['This video is made only as a full video ("format": "full").']);
}
// A video made only as a Short has no wide picture: its stills and its render are the Short's.
if (video.format === "short" && (command === "stills" || command === "render")) {
  try {
    if (command === "stills") {
      console.log(
        `Look at these before rendering:\n${(await shortStills(name, video)).map((f) => `  ${f}`).join("\n")}`,
      );
    } else {
      const file = await renderShortOnly(name, video);
      console.log(`\nRendered the Short, ${lengthOf(file).toFixed(1)} s: ${file}`);
    }
  } catch (error) {
    fail("No Short:", [(error as Error).message]);
  }
  process.exit(0);
}
if (command === "short") {
  const part = flags.includes("--part") ? Number(flags[flags.indexOf("--part") + 1]) : undefined;
  try {
    if (flags.includes("--stills")) {
      console.log(
        `Look at these before rendering the Short:\n${(await shortStills(name, video, part)).map((f) => `  ${f}`).join("\n")}`,
      );
    } else {
      const file = await makeShort(name, video, part);
      console.log(`Short, ${lengthOf(file).toFixed(1)} s: ${file}`);
    }
  } catch (error) {
    fail("No Short:", [(error as Error).message]);
  }
  process.exit(0);
}
if (command === "publish") {
  // Timed against the voice that exists now: your recording where there is one, the AI draft elsewhere.
  const files = publish(
    name,
    video,
    plan(lines, voiceClips(video, dirOf(name), lines, true), paceOf(video)),
    dirOf(name),
  );
  console.log(`For YouTube:\n${files.map((f) => `  ${f}`).join("\n")}`);
  process.exit(0);
}

// 2. Voice first. The scene lengths come from the clips.
if (command === "voice") {
  voiceClips(video, dirOf(name), lines);
  const recorded = lines.filter((line) => voiceOf(dirOf(name), line).source === "recorded").length;
  console.log(
    `Voice: ${recorded} of ${lines.length} sentences are your recording, ${video.manual ? "unrecorded sentences stay silent" : "other sentences use the draft voice when available"}.`,
  );
  if (flags.includes("--verify")) {
    const lost = verifyVoice(name, lines);
    if (lost.length) {
      fail("Listen to these clips. Their transcript does not match the sentence:", lost);
    }
    console.log("Voice ok: every clip says its sentence.");
  }
  process.exit(0);
}

// 3. Write the HyperFrames project and let HyperFrames check it.
const built = await buildVideo(name, {
  draft: command === "stills",
  forRender: command === "render",
});
console.log(`\nBuilt ${built.total} s of video in videos/${name}/build`);
scenesOf(video).forEach((scene, i) => {
  const plan = built.plans[i]!;
  console.log(
    `  ${String(i + 1).padStart(2)}  ${plan.start.toFixed(2).padStart(6)} s  ${plan.duration.toFixed(2).padStart(5)} s  ${scene.type}`,
  );
});
// A render starts at once and runs while HyperFrames checks the project.
const rendering =
  command === "render" ? renderVideo(name, built.plans, { findings: built.findings }) : undefined;
const findings = await built.findings;
for (const finding of findings) {
  console.log(`  ${finding.severity}: ${finding.text.slice(0, 260)}`);
}
const errors = findings.filter((f) => f.severity === "error");
if (errors.length) {
  await rendering;
  fail(
    "HyperFrames found errors:",
    errors.map((e) => e.text),
  );
}
console.log(`HyperFrames check: 0 errors, ${findings.length} warning(s).`);

if (command === "snapshot" || command === "stills") {
  console.log(
    `\nLook at these before rendering:\n${snapshotVideo(name, built.plans)
      .map((f) => `  ${f}`)
      .join("\n")}`,
  );
}
if (command === "render") {
  const file = (await rendering)!;
  console.log(`\nRendered ${lengthOf(file).toFixed(1)} s: ${file}`);
}
