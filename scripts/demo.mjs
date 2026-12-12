// Play a local demo in an isolated browser. Each action owns its time on screen.
// Capture settled states, so network and CPU latency never become pauses in the video.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { readFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
const [file, output] = process.argv.slice(2);
if (!file || !output) throw Error("Usage: node scripts/demo.mjs actions.json output.mp4");
const spec = JSON.parse(readFileSync(file, "utf8"));
const url = new URL(spec.url, pathToFileURL(resolve(file)));
if (!["file:", "http:", "https:"].includes(url.protocol)) throw Error("Use a page URL");
const dir = mkdtempSync(join(tmpdir(), "sketchcast-demo-"));
const browser = await chromium.launch();
try {
  const width = 1600,
    height = 900;
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: "reduce" });
  await page.goto(url.href);
  async function run(step) {
    const loc = step.target ? page.locator(step.target) : null;
    if (step.select !== undefined) await loc.selectOption(step.select);
    if (step.click && loc) await loc.click();
    if (step.waitFor) await page.locator(step.waitFor).first().waitFor();
    if (step.settle) await page.waitForTimeout(step.settle);
  }
  for (const step of spec.setup ?? []) await run(step);
  const track = [];
  let pointer = { x: width * 0.78, y: height * 0.8 },
    view = { x: width / 2, y: height / 2, z: 1 },
    n = 0;
  const fps = 24;
  const masks = (spec.mask ?? []).map((selector) => page.locator(selector));
  const snap = async () =>
    page.screenshot({ mask: masks, maskColor: "#282c36", animations: "disabled", type: "png" });
  const paint = await browser.newPage({ viewport: { width, height } });
  await paint.setContent(
    '<style>*{margin:0}canvas{display:block}</style><canvas width="1600" height="900"></canvas>',
  );
  for (const step of spec.steps) {
    const seconds = step.seconds ?? 2;
    if (!(Number.isFinite(seconds) && seconds > 0 && seconds <= 60))
      throw Error("Invalid action duration");
    if (step.waitFor) await page.locator(step.waitFor).first().waitFor();
    const loc = step.target ? page.locator(step.target) : null;
    if (loc) await loc.scrollIntoViewIfNeeded();
    const box = await loc?.boundingBox();
    const end =
      step.point ?? (box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : pointer);
    const z = step.zoom ?? 1;
    if (!(Number.isFinite(z) && z >= 1 && z <= 5)) throw Error("Invalid zoom");
    const limit = (v, d) => Math.min(d - d / (2 * z), Math.max(d / (2 * z), v));
    const target = { x: limit(end.x, width), y: limit(end.y, height), z };
    const before = await snap();
    if (step.click) {
      if (loc) await loc.click();
      else await page.mouse.click(end.x, end.y);
    }
    if (step.select !== undefined) await loc.selectOption(step.select);
    if (step.settle) await page.waitForTimeout(step.settle);
    if (step.fill !== undefined) await loc.fill(step.fill);
    if (step.key) await page.keyboard.press(step.key);
    if (step.reload) await page.reload();
    if (step.after) await page.locator(step.after).first().waitFor();
    if (step.expect) await page.getByText(step.expect, { exact: true }).first().waitFor();
    const after = await snap();
    await paint.evaluate(
      async (frames) => {
        window.framesToDraw = await Promise.all(
          frames.map(async (src) => {
            const img = new Image();
            img.src = "data:image/png;base64," + src;
            await img.decode();
            return img;
          }),
        );
      },
      [before, after].map((b) => b.toString("base64")),
    );
    const count = Math.ceil(seconds * fps),
      hit = Math.floor(Math.min(0.65, seconds * 0.45) * fps);
    const action = { ...step };
    delete action.fill;
    track.push({ ...action, at: n / fps, action: (n + hit) / fps, position: end });
    for (let i = 0; i < count; i++) {
      const u = Math.min(1, (i + 1) / (hit + 1)),
        k = u * u * (3 - 2 * u);
      const mix = (a, b) => a + (b - a) * k;
      const frame = await paint.evaluate(
        ({ x, y, cx, cy, z, age, click, key, caption }) => {
          const c = document.querySelector("canvas"),
            ctx = c.getContext("2d");
          ctx.drawImage(
            window.framesToDraw[age >= 0 ? 1 : 0],
            cx - 800 / z,
            cy - 450 / z,
            1600 / z,
            900 / z,
            0,
            0,
            1600,
            900,
          );
          ctx.save();
          ctx.translate((x - cx) * z + 800, (y - cy) * z + 450);
          if (click && age >= 0 && age < 11) {
            ctx.strokeStyle = "rgba(255,107,237," + (1 - age / 11) + ")";
            ctx.lineWidth = 5;
            ctx.beginPath();
            ctx.arc(0, 0, 12 + age * 4, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.lineWidth = 3;
          ctx.strokeStyle = "#161923";
          ctx.fillStyle = "#fff";
          const path = new Path2D("M0 0 L4 35 L12 26 L20 41 L27 37 L19 22 L31 21 Z");
          ctx.stroke(path);
          // oxlint-disable-next-line unicorn/no-array-fill-with-reference-type -- Canvas path, not an array.
          ctx.fill(path, "nonzero");
          ctx.restore();
          const text = caption || (age >= 0 ? key : "");
          if (text) {
            ctx.font = "600 28px system-ui";
            const w = ctx.measureText(text).width + 44;
            ctx.fillStyle = "#141824";
            ctx.beginPath();
            ctx.roundRect(800 - w / 2, 794, w, 62, 15);
            ctx.fill();
            ctx.fillStyle = "#fff";
            ctx.textAlign = "center";
            ctx.fillText(text, 800, 834);
          }
          return c.toDataURL("image/jpeg", 0.96).split(",")[1];
        },
        {
          x: mix(pointer.x, end.x),
          y: mix(pointer.y, end.y),
          cx: mix(view.x, target.x),
          cy: mix(view.y, target.y),
          z: mix(view.z, z),
          age: i - hit,
          click: step.click,
          key: step.key,
          caption: step.caption,
        },
      );
      writeFileSync(join(dir, String(n++).padStart(6, "0") + ".jpg"), Buffer.from(frame, "base64"));
    }
    pointer = end;
    view = target;
  }
  mkdirSync(dirname(output), { recursive: true });
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-y",
    "-framerate",
    String(fps),
    "-i",
    join(dir, "%06d.jpg"),
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    "15",
    "-g",
    "24",
    "-movflags",
    "+faststart",
    output,
  ]);
  writeFileSync(output + ".json", JSON.stringify(track, null, 2));
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
