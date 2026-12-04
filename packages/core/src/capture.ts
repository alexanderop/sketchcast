// A screenshot of a real page at the size of the picture, with the region the sentence is about
// measured on the page itself: no focus is guessed and checked on a still.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import type { Focus } from "@sketchcast/contracts/video";

export const VIEWPORT = { width: 1600, height: 900 };
// Room around the element, so the zoom does not cut its edges.
const PAD = 12;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What to measure: an element by a CSS selector, or the element whose text holds these words. */
export type Target = { selector: string } | { text: string };

/** A box on the page, in pixels of the viewport, as the shares of the image a `focus` takes. */
export function focusOf(box: Box, viewport = VIEWPORT, pad = PAD): Focus {
  const left = Math.max(0, box.x - pad);
  const top = Math.max(0, box.y - pad);
  const right = Math.min(viewport.width, box.x + box.width + pad);
  const bottom = Math.min(viewport.height, box.y + box.height + pad);
  if (right <= left || bottom <= top) {
    throw new Error("The element is not inside the screenshot.");
  }
  // Shares round inward to three places, so the region never leaves the image.
  const up = (n: number, of: number) => Math.ceil((n / of) * 1000);
  const down = (n: number, of: number) => Math.floor((n / of) * 1000);
  const x = up(left, viewport.width);
  const y = up(top, viewport.height);
  return {
    x: x / 1000,
    y: y / 1000,
    w: (down(right, viewport.width) - x) / 1000,
    h: (down(bottom, viewport.height) - y) / 1000,
  };
}

/** The script run in the page: finds the target, puts it in the middle of the view, and measures it. */
export function measureScript(target: Target): string {
  const find =
    "selector" in target
      ? `document.querySelector(${JSON.stringify(target.selector)})`
      : // The smallest element that holds the words, so a word in <code> inside them still counts.
        `[...document.body.querySelectorAll("*")].filter((el) => !el.closest("script,style") && el.textContent.replace(/\\s+/g, " ").includes(${JSON.stringify(target.text)})).sort((a, b) => a.textContent.length - b.textContent.length)[0] ?? null`;
  return `(() => { const el = ${find}; if (!el) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return JSON.stringify({ x: r.x, y: r.y, width: r.width, height: r.height }); })()`;
}

export interface Captured {
  file: string;
  focus?: Focus;
}

/** Opens the page in dark mode at 1600 x 900, measures the target and saves the screenshot to shots/. */
export function capture(dir: string, url: string, name: string, target?: Target): Captured {
  const session = `sketchcast-capture-${process.pid}`;
  const browse = (...args: string[]) =>
    execFileSync("agent-browser", ["--session", session, ...args], {
      encoding: "utf8",
      timeout: 60_000,
      stdio: ["ignore", "pipe", "pipe"],
    });
  const file = join(dir, "shots", name.endsWith(".png") ? name : `${name}.png`);
  mkdirSync(dirname(file), { recursive: true });
  try {
    browse("set", "viewport", String(VIEWPORT.width), String(VIEWPORT.height));
    browse("set", "media", "dark");
    browse("open", url);
    let focus: Focus | undefined;
    if (target) {
      const answer = JSON.parse(browse("eval", measureScript(target), "--json")) as {
        data?: { result?: unknown };
      };
      const result = answer.data?.result;
      if (typeof result !== "string") {
        const what = "selector" in target ? `"${target.selector}"` : `"${target.text}"`;
        throw new Error(`Nothing on ${url} matches ${what}.`);
      }
      focus = focusOf(JSON.parse(result) as Box);
    }
    browse("screenshot", file);
    // Beside the picture: where it came from, for the description's sources.
    writeFileSync(
      join(dirname(file), `${basename(file, ".png")}.json`),
      `${JSON.stringify({ url, ...target, ...(focus && { focus }) }, null, 2)}\n`,
    );
    return { file, ...(focus && { focus }) };
  } finally {
    try {
      browse("close");
    } catch {
      // The browser was never started.
    }
  }
}
