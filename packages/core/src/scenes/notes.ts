import type { Cue } from "../sound.ts";
import { tall, theme } from "../theme.ts";
import type { Note } from "../types.ts";
import { esc, t } from "./shared.ts";

// What a report draws onto a picture by hand: an arrow at the line that matters, a red box
// around a cell, a sticker with the verdict, a pointer at a number. They land one after the
// other, so the eye is led across the picture while the sentence runs.

const STICKER = { red: "#f0556a", yellow: "#ffd43b", green: "#57c26a" };
const POINTER = "#ffd43b";

interface Frame {
  width: number;
  height: number;
}

export interface DrawnNotes {
  style: string[];
  html: string;
  moves: string[];
}

/** The notes of one picture, as markup that lies over a frame of this size. */
export function drawNotes(
  notes: ReadonlyArray<Note>,
  key: string,
  cls: string,
  frame: Frame,
  at: number,
  length: number,
  cue: Cue,
): DrawnNotes {
  const html: string[] = [];
  const moves: string[] = [];
  const size = tall() ? 40 : 52;
  // A short picture draws its notes faster, so all of them are there before the cut.
  const first = Math.min(0.3, length * 0.2);
  const step = Math.min(0.4, (length * 0.55) / Math.max(1, notes.length));
  notes.forEach((note, n) => {
    const id = `${key}-note${n}`;
    const when = at + first + n * step;
    const px = (share: number, of: number) => Math.round(share * of * 10) / 10;
    if (note.note === "arrow") {
      const [x1, y1, x2, y2] = [
        px(note.from.x, frame.width),
        px(note.from.y, frame.height),
        px(note.to.x, frame.width),
        px(note.to.y, frame.height),
      ];
      // The line bends a little to one side, as a hand would draw it.
      const [dx, dy] = [x2 - x1, y2 - y1];
      const reach = Math.hypot(dx, dy) || 1;
      const [cx, cy] = [
        (x1 + x2) / 2 - (dy / reach) * reach * 0.18,
        (y1 + y2) / 2 + (dx / reach) * reach * 0.18,
      ];
      // The head opens back along the direction the line arrives from.
      const angle = Math.atan2(y2 - cy, x2 - cx);
      const wing = (turn: number) =>
        `${(x2 - Math.cos(angle + turn) * 46).toFixed(1)},${(y2 - Math.sin(angle + turn) * 46).toFixed(1)}`;
      html.push(
        `<svg class="${cls}-note" id="${id}" viewBox="0 0 ${frame.width} ${frame.height}" data-layout-allow-overlap><path id="${id}-line" d="M ${x1} ${y1} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x2} ${y2}" pathLength="1" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round" stroke-dasharray="1" /><polyline id="${id}-head" points="${wing(0.5)} ${x2},${y2} ${wing(-0.5)}" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" /></svg>`,
      );
      // Without `autoRound: false` GSAP rounds the offset of a line of length 1 and it pops in halfway.
      moves.push(
        `    tl.fromTo("#${id}-line", { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.3, ease: "power2.out", autoRound: false }, ${t(when)});`,
        `    tl.fromTo("#${id}-head", { opacity: 0 }, { opacity: 1, duration: 0.08 }, ${t(when + 0.26)});`,
      );
      if (note.text) {
        // The words sit at the tail, on the side away from the head.
        const left = x1 - (dx >= 0 ? 380 : -20);
        html.push(
          `<div class="${cls}-hand" id="${id}-text" style="left: ${left.toFixed(1)}px; top: ${(y1 - size * 0.7).toFixed(1)}px; width: 360px; text-align: ${dx >= 0 ? "right" : "left"}" data-layout-allow-overlap><span>${esc(note.text)}</span></div>`,
        );
        moves.push(
          `    tl.fromTo("#${id}-text", { opacity: 0 }, { opacity: 1, duration: 0.2 }, ${t(when)});`,
        );
      }
      cue(when + 0.1, "tick");
    }
    if (note.note === "box") {
      html.push(
        `<div class="${cls}-boxed" id="${id}" style="left: ${px(note.x, frame.width)}px; top: ${px(note.y, frame.height)}px; width: ${px(note.w, frame.width)}px; height: ${px(note.h, frame.height)}px" data-layout-allow-overlap></div>`,
      );
      moves.push(
        `    tl.fromTo("#${id}", { opacity: 0, scale: 1.25 }, { opacity: 1, scale: 1, duration: 0.25, ease: "power3.out" }, ${t(when)});`,
      );
      cue(when + 0.1, "tick");
    }
    if (note.note === "sticker") {
      const turn = note.turn ?? -5;
      html.push(
        `<div class="${cls}-sticker" id="${id}" style="left: ${px(note.x, frame.width)}px; top: ${px(note.y, frame.height)}px; background: ${STICKER[note.color ?? "red"]}" data-layout-allow-overlap>${esc(note.text.toUpperCase())}</div>`,
      );
      moves.push(
        `    tl.fromTo("#${id}", { opacity: 0, scale: 1.8, rotation: ${turn} }, { opacity: 1, scale: 1, rotation: ${turn}, duration: 0.22, ease: "back.out(2)" }, ${t(when)});`,
      );
      cue(when + 0.12, "pop");
    }
    if (note.note === "point") {
      // The tip of the pointer is at the spot; it comes from the side that has more room.
      const fromLeft = (note.from ?? (note.x > 0.5 ? "left" : "right")) === "left";
      const [w, h] = [150, 96];
      const shape = fromLeft
        ? `0,${h * 0.28} ${w * 0.55},${h * 0.28} ${w * 0.55},0 ${w},${h / 2} ${w * 0.55},${h} ${w * 0.55},${h * 0.72} 0,${h * 0.72}`
        : `${w},${h * 0.28} ${w * 0.45},${h * 0.28} ${w * 0.45},0 0,${h / 2} ${w * 0.45},${h} ${w * 0.45},${h * 0.72} ${w},${h * 0.72}`;
      html.push(
        `<svg class="${cls}-point" id="${id}" width="${w}" height="${h}" viewBox="-8 -8 ${w + 16} ${h + 16}" style="left: ${(px(note.x, frame.width) - (fromLeft ? w + 14 : -14)).toFixed(1)}px; top: ${(px(note.y, frame.height) - h / 2).toFixed(1)}px" data-layout-allow-overlap><polygon points="${shape}" fill="${POINTER}" stroke="#111" stroke-width="8" stroke-linejoin="round" /></svg>`,
      );
      const away = fromLeft ? -90 : 90;
      moves.push(
        `    tl.fromTo("#${id}", { opacity: 0, x: ${away} }, { opacity: 1, x: 0, duration: 0.25, ease: "back.out(2.2)" }, ${t(when)});`,
        `    tl.to("#${id}", { x: ${away / 5}, duration: 0.18, yoyo: true, repeat: 3, ease: "sine.inOut" }, ${t(when + 0.3)});`,
      );
      cue(when + 0.15, "pop");
    }
  });
  return {
    style: [
      `    .${cls}-note { position: absolute; left: 0; top: 0; width: ${frame.width}px; height: ${frame.height}px; overflow: visible; filter: drop-shadow(0 4px 0 rgba(0, 0, 0, 0.55)); }`,
      `    .${cls}-hand { position: absolute; font-family: ${theme.handFont}; font-size: ${size}px; line-height: 1.05; color: #fff; }`,
      // Handwriting lies on a dark strip, so it reads over code and small print.
      `    .${cls}-hand span { padding: 2px 16px; border-radius: 10px; background: rgba(10, 12, 16, 0.86); -webkit-box-decoration-break: clone; box-decoration-break: clone; }`,
      `    .${cls}-boxed { position: absolute; border: 7px solid ${STICKER.red}; border-radius: 8px; box-shadow: 0 0 0 3px rgba(0, 0, 0, 0.4); }`,
      `    .${cls}-sticker { position: absolute; padding: 8px 22px; border-radius: 6px; color: #111; font-family: ${theme.loudFont}; font-weight: 900; font-size: ${tall() ? 46 : 60}px; letter-spacing: 0.03em; white-space: nowrap; box-shadow: 0 8px 0 rgba(0, 0, 0, 0.45); }`,
      `    .${cls}-point { position: absolute; overflow: visible; }`,
    ],
    html: html.join(""),
    moves,
  };
}
