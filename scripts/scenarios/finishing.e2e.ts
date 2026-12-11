import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { expect, it } from "vite-plus/test";
import { sketchcast } from "./sketchcast.ts";

it("cuts the picture, animates an overlay, tracks a polygon, edits sound and exports the result", async () => {
  const script = {
    title: "Finish",
    manual: true,
    parts: [
      {
        name: "Demo",
        scenes: [
          { type: "code", code: "const one = 1", lang: "ts", say: "Start here." },
          { type: "keyword", text: "Done", say: "Finish here." },
        ],
      },
    ],
  };
  await using app = await sketchcast({ finish: script }, false, (library) => {
    const out = join(library, "finish", "out");
    mkdirSync(out);
    execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "testsrc2=s=640x360:d=4.4",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      join(out, "finish.mp4"),
    ]);
  });
  let p = app.page;
  p.setDefaultTimeout(10000);
  await app.open("finish");
  await p.getByRole("button", { name: "Skip", exact: true }).click();
  await p.getByRole("button", { name: "More video actions" }).click();
  await p.getByRole("button", { name: /^Render, up to date/ }).press("Enter");
  const tab = p.context().waitForEvent("page");
  await p.getByRole("link", { name: "Open finishing editor" }).click();
  p = await tab;
  p.setDefaultTimeout(10000);
  await p.getByLabel("Playhead").fill("0.5");
  await p.getByRole("button", { name: "Split at playhead" }).click();
  await p.getByRole("button", { name: "Ripple delete picture" }).click();
  await p.getByLabel("Hold final frame (s)").fill("0.3");
  await p.getByLabel("Hold final frame (s)").press("Tab");
  await p.getByRole("button", { name: "Text", exact: true }).click();
  await p.getByLabel("Text", { exact: true }).fill("Across the cut");
  await p.getByLabel("Text", { exact: true }).press("Tab");
  await p.getByLabel("Playhead").fill("1.2");
  await p.getByLabel("Percent").fill("68");
  await p.getByLabel("Percent").press("Tab");
  await p
    .getByLabel("Import overlay")
    .setInputFiles(new URL("../../videos/showcase/shots/editor.png", import.meta.url).pathname);
  await p.getByRole("heading", { name: "image overlay" }).waitFor();
  await p.getByLabel("End (s)").fill("3.5");
  await p.getByLabel("End (s)").press("Tab");
  await p.getByRole("button", { name: "Blur mask" }).click();
  await p.getByRole("button", { name: "Draw polygon" }).click();
  const canvas = p.getByLabel("Composition preview");
  for (const [x, y] of [
    [100, 100],
    [160, 100],
    [150, 155],
  ])
    await canvas.click({ position: { x: x!, y: y! } });
  await p.getByRole("button", { name: "Finish polygon" }).click();
  await p.getByRole("button", { name: "Track forward" }).click();
  await p.getByText(/Tracked \d+ positions/).waitFor();
  await p
    .getByRole("button", { name: /^sound \d/ })
    .first()
    .click();
  await p.getByLabel("Gain", { exact: true }).fill("0.4");
  await p.getByLabel("Gain", { exact: true }).press("Tab");
  const length = await p.getByLabel("Duration (s)").inputValue();
  const box = await p.locator("canvas.wave").boundingBox();
  if (!box) throw Error("Waveform is missing");
  await p.mouse.move(box.x + box.width * 0.1, box.y + box.height / 2);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2);
  await p.mouse.up();
  expect(Number(await p.getByLabel("Duration (s)").inputValue())).toBeLessThan(Number(length));
  await p.getByLabel("Gain multiplier").fill("0.8");
  await p.getByLabel("Gain multiplier").press("Tab");
  await p.reload();
  await p.getByRole("button", { name: "Across the cut" }).waitFor();
  const edited = p.waitForEvent("download", { timeout: 60000 });
  await p.getByRole("button", { name: "Export edited video" }).click();
  const file = await edited;
  const path = await file.path();
  const streams = execFileSync(
    "ffprobe",
    ["-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", path!],
    { encoding: "utf8" },
  );
  expect(streams).toContain("video");
  expect(streams).toContain("audio");
}, 180000);
