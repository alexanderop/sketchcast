import { regenerate } from "./regenerate.ts";
import {
  existsSync,
  readFileSync,
  renameSync,
  mkdirSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { join, relative, resolve } from "node:path";
import { decodeVideoSync, type Video } from "@sketchcast/contracts/video";
import { folderFiles } from "./files.node.ts";
import { checkVideo } from "./rules.ts";

// A preview never overwrites visual edits. Only the author's own Node process runs TypeScript.
export function writeMotion(dir: string, video: Video, apply: boolean | "merge" = false) {
  const file = join(dir, apply ? "script.json" : "motion.preview.json");
  const baseline = join(dir, "motion.base.json");
  const read = (path: string) => decodeVideoSync(JSON.parse(readFileSync(path, "utf8")));
  let script = decodeVideoSync(video);
  if (apply === "merge" && existsSync(file)) {
    if (!existsSync(baseline))
      throw new Error(
        "Missing motion.base.json. Compare the preview before establishing a baseline with --apply.",
      );
    const result = regenerate(read(baseline), read(file), script);
    if (result.conflicts.length) {
      writeFileSync(join(dir, "motion.preview.json"), JSON.stringify(result.value, null, 2) + "\n");
      throw new Error(
        "Kept the current script. Resolve conflicts in motion.preview.json: " +
          result.conflicts.join(", "),
      );
    }
    script = decodeVideoSync(result.value);
  }
  const problems = checkVideo(script, folderFiles(dir));
  if (problems.length) throw new Error(problems.join("\n"));
  if (apply && existsSync(file))
    writeFileSync(join(dir, "motion.previous.json"), readFileSync(file));
  writeFileSync(file + ".tmp", JSON.stringify(script, null, 2) + "\n");
  renameSync(file + ".tmp", file);
  if (apply) writeFileSync(baseline, JSON.stringify(video, null, 2) + "\n");
  return file;
}

// Create a separate project. Never evaluate scripts received from a video folder on the server.
export function startMotion(root: string, name: string) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(name))
    throw new Error("Choose a video name with letters, digits, hyphens or underscores.");
  const dir = resolve(root, name);
  mkdirSync(root, { recursive: true });
  mkdirSync(dir);
  const src = relative(realpathSync(dir), import.meta.dirname).replaceAll("\\", "/");
  const path = (file: string) =>
    JSON.stringify((src.startsWith(".") ? src : "./" + src) + "/" + file);
  const source = `import { canvas, flow, say, label } from ${path("motion.ts")};
import { writeMotion } from ${path("motion.node.ts")};

const route = flow([
  { id: "request", text: "Request", cue: "request" },
  { id: "build", text: "Build", cue: "build", color: "accent" },
  { id: "review", text: "Review", cue: "review", color: "good" },
]);
const title = label("title", "From idea to review", [0.05, 0.14, 0.9, 0.09]);
const demo = canvas(
  [title, ...route.items],
  say("Start with a request, build the change, then review it before merging the code.", route.moves),
);

const video = { title: "${name}", parts: [{ name: "First scene", scenes: [demo] }] };
console.log(writeMotion(import.meta.dirname, video, process.argv.includes("--merge") ? "merge" : process.argv.includes("--apply")));
`;
  const file = join(dir, "motion.ts");
  writeFileSync(file, source, { flag: "wx" });
  return file;
}
