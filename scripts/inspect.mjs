import { chromium } from "playwright";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { join, resolve, sep } from "node:path";
import { buildProgram } from "../packages/core/src/program.ts";
import { dirOf, loadVideo } from "../packages/core/src/pipeline.ts";

const [name, first = "0", last, number = "9", shape = "wide"] = process.argv.slice(2);
if (!name || !/^[a-zA-Z0-9_-]+$/.test(name)) throw Error("Supply a video folder name");
const program = await buildProgram(name, loadVideo(name), shape === "tall" ? "tall" : "wide");
const start = Number(first),
  end = last === undefined ? program.total : Number(last),
  count = Number(number);
if (
  !(
    start >= 0 &&
    end >= start &&
    end <= program.total + 0.01 &&
    Number.isInteger(count) &&
    count >= 1 &&
    count <= 120
  )
)
  throw Error("Use a valid time range and 1 to 120 samples");
const root = resolve(dirOf(name)),
  out = join(root, "out", "inspection");
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const frames = [];
try {
  const page = await browser.newPage({
    viewport: shape === "tall" ? { width: 720, height: 1280 } : { width: 1280, height: 720 },
  });
  const origin = "http://preview.local";
  await page.route(origin + "/**", async (route) => {
    const pathname = decodeURIComponent(new URL(route.request().url()).pathname);
    if (pathname === "/") return route.fulfill({ contentType: "text/html", body: program.html });
    if (pathname === "/media/_fonts/Excalifont-Regular.woff2")
      return route.fulfill({
        path: resolve(import.meta.dirname, "../apps/web/src/Excalifont-Regular.woff2"),
      });
    const prefix = "/media/" + name + "/file/";
    const path = resolve(root, pathname.slice(prefix.length));
    if (!pathname.startsWith(prefix) || !path.startsWith(root + sep) || !existsSync(path))
      return route.abort();
    return route.fulfill({ path });
  });
  await page.goto(origin);
  await page.evaluate(async () => {
    await document.fonts.ready;
    if (!window.gsap || !Object.keys(window.__timelines).length)
      throw Error("Monitor did not load");
  });
  for (let i = 0; i < count; i++) {
    const at = Math.min(
      program.total - 0.001,
      start + ((end - start) * i) / Math.max(1, count - 1),
    );
    const layout = await page.evaluate(async (time) => {
      window.dispatchEvent(new MessageEvent("message", { data: { type: "seek", time } }));
      await Promise.all(
        [...document.querySelectorAll("video")]
          .filter((v) => v.seeking)
          .map(
            (v) =>
              new Promise((resolve) => {
                v.addEventListener("seeked", resolve, { once: true });
                setTimeout(resolve, 1500);
              }),
          ),
      );
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const boxes = [];
      for (const node of document.querySelectorAll("[data-place]")) {
        const rect = node.getBoundingClientRect();
        const child = node.firstElementChild;
        if (
          !rect.width ||
          !rect.height ||
          Number(getComputedStyle(node).opacity) < 0.05 ||
          (child && Number(getComputedStyle(child).opacity) < 0.05)
        )
          continue;
        const { x, y, width, height } = rect;
        boxes.push({
          id: node.dataset.place,
          x,
          y,
          width,
          height,
          outside: x < 0 || y < 0 || rect.right > innerWidth || rect.bottom > innerHeight,
        });
      }
      const overlaps = boxes.flatMap((a, i) =>
        boxes
          .slice(i + 1)
          .flatMap((b) =>
            a.x < b.x + b.width &&
            b.x < a.x + a.width &&
            a.y < b.y + b.height &&
            b.y < a.y + a.height
              ? [[a.id, b.id]]
              : [],
          ),
      );
      return { boxes, overlaps };
    }, at);
    const file = String(i).padStart(3, "0") + ".png";
    await page.screenshot({ path: join(out, file) });
    frames.push({ file, at, ...layout });
  }
} finally {
  await browser.close();
}
const ff = (args) => execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...args], { cwd: out });
const columns = Math.ceil(Math.sqrt(count));
if (existsSync(join(out, "sheet.png")))
  renameSync(join(out, "sheet.png"), join(out, "previous.png"));
ff([
  "-i",
  "%03d.png",
  "-vf",
  `scale=540:-2,tile=${columns}x${Math.ceil(count / columns)}:nb_frames=${count}:padding=6:color=0x343b47`,
  "-frames:v",
  "1",
  "sheet.png",
]);
if (existsSync(join(out, "previous.png")))
  ff([
    "-i",
    "previous.png",
    "-i",
    "sheet.png",
    "-filter_complex",
    "[0]scale=-2:720[a];[1]scale=-2:720[b];[a][b]hstack",
    "-frames:v",
    "1",
    "compare.png",
  ]);
const movie = join(root, "out", name + ".mp4");
let audio;
if (existsSync(movie) && end > start) {
  ff([
    "-ss",
    String(start),
    "-i",
    movie,
    "-t",
    String(end - start),
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-c:a",
    "aac",
    "range.mp4",
  ]);
  audio = spawnSync(
    "ffmpeg",
    ["-i", "range.mp4", "-af", "volumedetect,silencedetect=n=-45dB:d=0.8", "-f", "null", "-"],
    { cwd: out, encoding: "utf8" },
  )
    .stderr.split("\n")
    .filter((s) => /mean_volume|max_volume|silence_/.test(s));
}
writeFileSync(
  join(out, "report.json"),
  JSON.stringify(
    {
      frames,
      scenes: program.scenes,
      voices: program.clips.filter((c) => c.kind === "voice"),
      audio,
    },
    null,
    2,
  ),
);
console.log(out);
