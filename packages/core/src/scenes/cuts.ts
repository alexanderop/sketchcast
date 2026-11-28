import { wordAt, wordStarts } from "../align.ts";
import type { Cue } from "../sound.ts";
import { tall, theme } from "../theme.ts";
import type { Beat, ScenePlan } from "../timeline.ts";
import type { Cut, CutsScene } from "../types.ts";
import { drawGraphic } from "./graphics.ts";
import { drawNotes } from "./notes.ts";
import { esc, sceneFile, t } from "./shared.ts";

// A report changes the picture every few seconds while one sentence runs. Each picture fills the
// frame, cuts in hard and never stands still. What sits on top of it (a marker over a quote, a
// few loud words, a name tag, a cut-out figure) lands a moment after the cut, so the eye has
// somewhere to go.

const MARKER = "rgba(255, 221, 51, 0.42)";

/**
 * When each picture comes in, in seconds from the start of the scene. A picture with `on` comes
 * in when that word is spoken: at the second Whisper heard it, or, for a clip nobody has heard
 * yet, at its place in the written sentence. The others share the time evenly. A cut never lands
 * closer than half a second to the one before.
 */
export function cutTimes(
  scene: Pick<CutsScene, "cuts" | "say">,
  beat: Pick<Beat, "at" | "length" | "words">,
): number[] {
  const say = scene.say.toLowerCase();
  const heard = beat.words && wordStarts(scene.say, beat.words);
  const times: number[] = [];
  scene.cuts.forEach((cut, index) => {
    if (index === 0) {
      times.push(0);
      return;
    }
    const found = cut.on ? say.indexOf(cut.on.toLowerCase()) : -1;
    const share = found >= 0 ? found / Math.max(say.length, 1) : index / scene.cuts.length;
    const spoken = found >= 0 ? heard?.[wordAt(scene.say, found)] : undefined;
    times.push(Math.max(times[index - 1]! + 0.5, beat.at + (spoken ?? beat.length * share)));
  });
  return times.map((time) => Math.round(time * 100) / 100);
}

// Seconds a picture needs to move in. The one before it stays that long underneath.
const OVERLAP = 0.3;

type Entrance = NonNullable<Cut["in"]>;

/**
 * The entrance a report gives a picture that names none. Measured on Fireship's videos, about
 * two cuts in three are hard and the rest move, so this does the same, and never twice alike in
 * a row. The first picture of a scene has nothing under it, so it does not slide.
 */
export function autoEntrance(scene: number, index: number): Entrance {
  const turn = scene * 2 + index;
  if (turn % 3 !== 1) return "cut";
  const moving: Entrance[] = index === 0 ? ["zoom", "wipe"] : ["push", "zoom", "rise", "wipe"];
  if (turn % 11 === 4) return "glitch";
  return moving[Math.floor(turn / 3) % moving.length]!;
}

/** The moves of one entrance on the layer that holds the whole picture. */
function entrance(kind: Entrance, target: string, at: number, box: Box): string[] {
  switch (kind) {
    case "push":
      return [
        `    tl.fromTo("${target}", { x: ${box.width} }, { x: 0, duration: ${OVERLAP}, ease: "power3.inOut" }, ${t(at)});`,
      ];
    case "rise":
      return [
        `    tl.fromTo("${target}", { y: ${box.height} }, { y: 0, duration: ${OVERLAP}, ease: "power3.inOut" }, ${t(at)});`,
      ];
    case "zoom":
      return [
        `    tl.fromTo("${target}", { scale: 0.55, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.28, ease: "back.out(1.5)" }, ${t(at)});`,
      ];
    case "wipe":
      return [
        `    tl.fromTo("${target}", { clipPath: "inset(0% 100% 0% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: ${OVERLAP}, ease: "power3.out" }, ${t(at)});`,
      ];
    case "glitch":
      // Four jolts of two frames each, then it sits still.
      return [
        [70, -14],
        [-46, 9],
        [22, -5],
        [0, 0],
      ].map(
        ([x, skew], n) =>
          `    tl.set("${target}", { x: ${x}, skewX: ${skew}, opacity: ${n % 2 === 0 && n < 3 ? 0.75 : 1} }, ${t(at + n * 0.066)});`,
      );
    case "cut":
      return [];
  }
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

const region = (box: Box, focus: { x: number; y: number; w: number; h: number }) =>
  `left: ${(focus.x * box.width).toFixed(1)}px; top: ${(focus.y * box.height).toFixed(1)}px; width: ${(focus.w * box.width).toFixed(1)}px; height: ${(focus.h * box.height).toFixed(1)}px;`;

/** Several pictures under one sentence. `url` turns a path of the script into an address. */
export function cutsScene(
  scene: CutsScene,
  plan: ScenePlan,
  id: string,
  url: (path: string) => string,
  cue: Cue,
  /** Pictures without an `in` get one picked for them, as a report does. */
  auto = false,
): string {
  // The frame is the whole wide picture. A tall picture keeps the 16:9 frame across its middle.
  const width = theme.width;
  const height = tall() ? Math.round((width * 9) / 16) : theme.height;
  const box: Box = { left: 0, top: Math.round((theme.height - height) / 2), width, height };
  const beat = plan.beats[0]!;
  const starts = cutTimes(scene, beat);
  const loud = tall() ? 76 : 112;

  const style: string[] = [
    `    #${id}-stage { position: absolute; inset: 0; background: #000; }`,
    `    .${id}-cut { position: absolute; left: ${box.left}px; top: ${box.top}px; width: ${box.width}px; height: ${box.height}px; overflow: hidden; background: #000; }`,
    `    .${id}-pic { position: absolute; inset: 0; }`,
    `    .${id}-pic img, .${id}-film { display: block; width: ${box.width}px; height: ${box.height}px; object-fit: cover; object-position: top; }`,
    // The page at an angle, a little smaller than the frame, with a shadow under it.
    `    .${id}-tilt { position: absolute; left: 0; top: 0; width: ${box.width}px; height: ${box.height}px; overflow: hidden; border-radius: 22px; box-shadow: 0 50px 120px rgba(0, 0, 0, 0.75), 0 0 0 2px ${theme.box}; transform-origin: center; transform: perspective(2200px) rotateY(-16deg) rotateX(7deg) scale(0.8); }`,
    `    .${id}-dim { position: absolute; inset: 0; background: rgba(8, 10, 14, 0.58); }`,
    `    .${id}-header { position: absolute; left: 0; right: 0; top: ${tall() ? 30 : 44}px; text-align: center; font-family: ${theme.loudFont}; font-weight: 900; font-size: ${tall() ? 52 : 68}px; letter-spacing: 0.05em; color: #fff; -webkit-text-stroke: ${tall() ? 10 : 14}px #000; paint-order: stroke fill; }`,
    `    .${id}-kick { position: absolute; inset: 0; }`,
    `    .${id}-ground { position: absolute; inset: 0; background: ${theme.ground}; }`,
    `    .${id}-mark { position: absolute; border-radius: 6px; background: ${MARKER}; transform-origin: left center; }`,
    `    .${id}-caption { position: absolute; left: 60px; right: 60px; bottom: ${tall() ? 40 : 90}px; text-align: center; font-family: ${theme.loudFont}; font-weight: 900; font-size: ${loud}px; line-height: 1.05; color: #fff; -webkit-text-stroke: ${Math.round(loud * 0.2)}px #000; paint-order: stroke fill; }`,
    `    .${id}-tag { position: absolute; left: ${tall() ? 40 : 90}px; bottom: ${tall() ? 40 : 100}px; padding: 10px 26px; border-radius: 8px; background: ${theme.accent}; color: #111; font-family: ${theme.loudFont}; font-weight: 900; font-size: ${tall() ? 44 : 56}px; letter-spacing: 0.04em; }`,
    `    .${id}-cutout { position: absolute; right: ${tall() ? 0 : 40}px; bottom: 0; height: ${Math.round(box.height * 0.72)}px; width: auto; }`,
  ];
  // How each picture comes in. A recording is timed by its own tag, so it always cuts hard.
  const seed = Number(id.replace(/\D/g, "")) || 0;
  const enters = scene.cuts.map((cut, index) =>
    cut.video ? "cut" : (cut.in ?? (auto ? autoEntrance(seed, index) : "cut")),
  );
  const body: string[] = [];
  const moves: string[] = [];
  let noted = false;

  scene.cuts.forEach((cut: Cut, index) => {
    const at = starts[index]!;
    const until = starts[index + 1] ?? plan.duration;
    const length = Math.max(0.1, Math.round((until - at) * 100) / 100);
    // A picture stays under the next one while that one moves in.
    const next = enters[index + 1];
    const stays =
      next !== undefined && next !== "cut" ? Math.min(OVERLAP, plan.duration - until) : 0;
    const shown = Math.round((length + stays) * 100) / 100;
    const key = `${id}-c${index}`;
    const timing = `class="clip ${id}-cut" data-start="${t(at)}" data-duration="${t(shown)}" data-track-index="${index + 1}"`;
    const marks = (cut.marks ?? [])
      .map(
        (mark, n) =>
          `<div class="${id}-mark" id="${key}-m${n}" style="${region(box, mark)}" data-layout-allow-overlap></div>`,
      )
      .join("");
    // What lies over the picture stays put while the picture moves under it. Over a name tag, the
    // loud words move up a line.
    const drawnNotes = cut.notes?.length
      ? drawNotes(cut.notes, key, id, box, at, length, cue)
      : undefined;
    if (drawnNotes) {
      if (!noted) style.push(...drawnNotes.style);
      noted = true;
      moves.push(...drawnNotes.moves);
    }
    // Notes on a still move with it when it zooms. On anything else they lie over the frame.
    const still = !cut.graphic && !cut.video;
    const side = cut.cutoutSide ?? "right";
    const over = [
      !still && drawnNotes ? drawnNotes.html : "",
      cut.cutout
        ? `<img class="${id}-cutout" id="${key}-cutout" src="${url(cut.cutout)}" alt="" style="${side === "left" ? `left: ${tall() ? 0 : 40}px; right: auto` : side === "center" ? `left: 0; right: 0; margin: 0 auto` : ""}" data-layout-allow-overlap />`
        : "",
      cut.header
        ? `<div class="${id}-header" id="${key}-header" data-layout-allow-overlap>${esc(cut.header.toUpperCase())}</div>`
        : "",
      cut.tag
        ? `<div class="${id}-tag" id="${key}-tag" data-layout-allow-overlap>${esc(cut.tag.toUpperCase())}</div>`
        : "",
      cut.caption
        ? `<div class="${id}-caption" id="${key}-caption"${cut.tag ? ` style="bottom: ${tall() ? 130 : 200}px"` : ""} data-layout-allow-overlap>${esc(cut.caption.toUpperCase())}</div>`
        : "",
    ].join("");

    const dim = cut.dim ? `<div class="${id}-dim"></div>` : "";
    // The layer a punch moves: everything of the picture at once.
    const enter = enters[index]!;
    const moves_out = !cut.video && (next === "push" || next === "rise");
    const kick = (inner: string) =>
      cut.punch || enter !== "cut" || moves_out
        ? `<div class="${id}-kick" id="${key}-kick">${inner}</div>`
        : inner;
    // A picture that moves in shows the one before it around its edges, so its frame is clear and
    // the layer that moves carries the ground.
    const bare = enter !== "cut" && index > 0 ? ` style="background: none"` : "";
    if (enter !== "cut") {
      moves.push(...entrance(enter, `#${key}-kick`, at, box));
      cue(at + 0.08, enter === "wipe" || enter === "glitch" ? "tick" : "whoosh");
    }
    // The old picture leaves the way the new one arrives.
    if (moves_out) {
      const axis = next === "push" ? `x: ${-box.width}` : `y: ${-box.height}`;
      moves.push(
        `    tl.to("#${key}-kick", { ${axis}, duration: ${OVERLAP}, ease: "power3.inOut" }, ${t(until)});`,
      );
    }
    if (cut.punch && !cut.video && enter === "cut") {
      cue(at + 0.05, "whoosh");
      moves.push(
        `    tl.fromTo("#${key}-kick", { scale: 1.16 }, { scale: 1, duration: 0.24, ease: "power3.out" }, ${t(at)});`,
      );
    }
    if (cut.graphic) {
      const drawn = drawGraphic(cut.graphic, key, box, at, length, cue, url);
      style.push(...drawn.style);
      moves.push(...drawn.moves);
      body.push(
        `      <div id="${key}" ${timing}${bare}>${kick(`${drawn.html}${dim}${over}`)}</div>`,
      );
    } else if (cut.video) {
      // A recording is timed by its own tag, so what lies over it is a layer of its own.
      body.push(
        `      <video id="${key}" class="clip ${id}-cut ${id}-film" src="${url(cut.video)}" muted playsinline data-start="${t(at)}" data-duration="${t(length)}" data-media-start="${cut.from ?? 0}" data-track-index="${index + 1}"></video>`,
      );
      if (marks || over || dim) {
        body.push(
          `      <div id="${key}-over" ${timing.replace(`${id}-cut"`, `${id}-cut" style="background: none"`)} data-layout-allow-overlap>${dim}${marks}${over}</div>`,
        );
      }
    } else {
      const picture = `<div class="${id}-pic" id="${key}-pic"><img src="${url(cut.image ?? "")}" alt="" />${marks}${drawnNotes ? drawnNotes.html : ""}</div>`;
      // A tilted page keeps its own frame: the holder is turned once, the page moves inside it.
      body.push(
        `      <div id="${key}" ${timing}${bare || (cut.tilt ? ` style="background: ${theme.ground}"` : "")}>${kick(`${cut.tilt ? `${bare ? `<div class="${id}-ground"></div>` : ""}<div class="${id}-tilt">${picture}</div>` : picture}${dim}${over}`)}</div>`,
      );
      // The push-in ends with the region in the middle of the frame, as large as it fits. The
      // picture never moves so far that its edge shows.
      const zoom = cut.zoom;
      const to = zoom ? Math.min(2.2, Math.max(1.2, 0.85 / Math.max(zoom.w, zoom.h))) : 1.1;
      const reach = (share: number, size: number) => {
        const limit = ((to - 1) * size) / 2;
        return Math.max(-limit, Math.min(limit, (0.5 - share) * size * to));
      };
      const x = zoom ? reach(zoom.x + zoom.w / 2, box.width) : 0;
      const y = zoom ? reach(zoom.y + zoom.h / 2, box.height) : 0;
      moves.push(
        `    tl.fromTo("#${key}-pic", { scale: 1, x: 0, y: 0 }, { scale: ${to.toFixed(3)}, x: ${x.toFixed(1)}, y: ${y.toFixed(1)}, duration: ${t(zoom ? Math.min(length, 1.2) : length)}, ease: "${zoom ? "power3.out" : "none"}" }, ${t(at)});`,
      );
    }

    (cut.marks ?? []).forEach((_, n) => {
      moves.push(
        `    tl.fromTo("#${key}-m${n}", { scaleX: 0 }, { scaleX: 1, duration: 0.35, ease: "power2.out" }, ${t(at + 0.25 + n * 0.3)});`,
      );
    });
    if (cut.cutout) {
      cue(at + 0.2, "whoosh");
      moves.push(
        `    tl.fromTo("#${key}-cutout", { y: ${Math.round(box.height * 0.75)} }, { y: 0, duration: 0.35, ease: "back.out(1.6)" }, ${t(at + 0.05)});`,
      );
    }
    if (cut.header) {
      moves.push(
        `    tl.fromTo("#${key}-header", { opacity: 0, y: -30 }, { opacity: 1, y: 0, duration: 0.25, ease: "power3.out" }, ${t(at + 0.1)});`,
      );
    }
    if (cut.tag) {
      moves.push(
        `    tl.fromTo("#${key}-tag", { opacity: 0, x: -60 }, { opacity: 1, x: 0, duration: 0.3, ease: "power3.out" }, ${t(at + 0.25)});`,
      );
    }
    if (cut.caption) {
      const landAt = at + Math.min(0.5, length * 0.3);
      cue(landAt + 0.15, "pop");
      moves.push(
        `    tl.fromTo("#${key}-caption", { opacity: 0, scale: 0.7 }, { opacity: 1, scale: 1, duration: 0.3, ease: "back.out(2.4)" }, ${t(landAt)});`,
      );
    }
  });

  return sceneFile(
    id,
    plan.duration,
    style.join("\n"),
    `    <div id="${id}-stage">\n${body.join("\n")}\n    </div>`,
    moves.join("\n"),
  );
}
