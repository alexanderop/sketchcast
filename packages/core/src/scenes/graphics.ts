import type { Cue } from "../sound.ts";
import { tall, theme } from "../theme.ts";
import type { Graphic } from "../types.ts";
import { esc, t } from "./shared.ts";

// Pictures a report draws when a fact has no page to show: how many of a set, where points lie
// on a line, how two sizes compare, how big a number is. Each one fills the frame on the dark
// ground and builds up while its part of the sentence is spoken.

export interface Drawn {
  style: string[];
  html: string;
  moves: string[];
}

interface Frame {
  width: number;
  height: number;
}

const number = (value: number) => value.toLocaleString("en-US");

function grid(
  g: Extract<Graphic, { kind: "grid" }>,
  key: string,
  frame: Frame,
  at: number,
  length: number,
  cue: Cue,
): Drawn {
  const from = g.from ?? 1;
  const columns = Math.min(g.count, 10);
  const rows = Math.ceil(g.count / columns);
  const room = {
    width: frame.width * (g.label && !tall() ? 0.56 : 0.86),
    height: frame.height * (g.label && tall() ? 0.66 : 0.8),
  };
  const cell = Math.floor(Math.min(room.width / columns, room.height / rows));
  const lit = new Set(g.lit);
  const cells = Array.from({ length: g.count }, (_, i) => {
    const value = from + i;
    return `<div class="${key}-cell${lit.has(value) ? ` ${key}-lit` : ""}">${value}</div>`;
  }).join("");
  // The lit cells light up in order across the first half of the picture's time.
  const spread = Math.min(1.6, length * 0.5);
  cue(at + 0.3, "tick");
  return {
    style: [
      `    #${key}-g { position: absolute; inset: 0; display: flex; flex-direction: ${tall() ? "column" : "row"}; align-items: center; justify-content: center; gap: ${tall() ? 30 : 70}px; background: ${theme.ground}; }`,
      `    #${key}-grid { display: grid; grid-template-columns: repeat(${columns}, ${cell}px); }`,
      `    .${key}-cell { width: ${cell}px; height: ${cell}px; display: flex; align-items: center; justify-content: center; font-family: ${theme.codeFont}; font-size: ${Math.round(cell * 0.36)}px; color: ${theme.ink}; opacity: 0.28; box-shadow: inset 0 0 0 1px ${theme.box}; }`,
      `    #${key}-label { max-width: ${tall() ? frame.width - 120 : Math.round(frame.width * 0.3)}px; font-family: ${theme.loudFont}; font-weight: 900; font-size: ${tall() ? 64 : 84}px; line-height: 1.05; color: #fff; }`,
    ],
    html: `<div id="${key}-g"><div id="${key}-grid">${cells}</div>${g.label ? `<div id="${key}-label">${esc(g.label)}</div>` : ""}</div>`,
    moves: [
      `    tl.fromTo("#${key}-grid", { scale: 0.92 }, { scale: 1, duration: 0.4, ease: "power3.out" }, ${t(at)});`,
      `    tl.to(".${key}-lit", { opacity: 1, backgroundColor: "${theme.accent}", color: "#111", duration: 0.2, stagger: ${(spread / Math.max(1, g.lit.length)).toFixed(3)}, ease: "power2.out" }, ${t(at + 0.3)});`,
    ],
  };
}

function line(
  g: Extract<Graphic, { kind: "line" }>,
  key: string,
  frame: Frame,
  at: number,
  length: number,
  cue: Cue,
): Drawn {
  const left = frame.width * 0.1;
  const span = frame.width * 0.8;
  const middle = frame.height * 0.56;
  const x = (value: number) => left + ((value - g.from) / Math.max(g.to - g.from, 1e-9)) * span;
  const size = tall() ? 40 : 52;
  // A short picture builds up faster, so everything is on screen before the cut.
  const first = Math.min(0.45, length * 0.25);
  const gap = Math.min(0.45, (length * 0.45) / Math.max(1, g.points.length));
  g.points.forEach((_, n) => cue(at + first + n * gap, "tick"));
  return {
    style: [
      `    #${key}-g { position: absolute; inset: 0; background: ${theme.ground}; }`,
      `    #${key}-axis { position: absolute; left: ${left}px; top: ${middle}px; width: ${span}px; height: 6px; border-radius: 3px; background: ${theme.ink}; transform-origin: left center; }`,
      `    .${key}-end { position: absolute; top: ${middle + 28}px; width: 200px; margin-left: -100px; text-align: center; font-family: ${theme.codeFont}; font-size: ${Math.round(size * 0.7)}px; color: ${theme.ink}; opacity: 0.5; }`,
      `    .${key}-dot { position: absolute; top: ${middle - 19}px; width: 44px; height: 44px; margin-left: -22px; border-radius: 50%; background: ${theme.accent}; box-shadow: 0 0 0 8px ${theme.ground}; }`,
      `    .${key}-name { position: absolute; width: 360px; margin-left: -180px; text-align: center; font-family: ${theme.loudFont}; font-weight: 900; font-size: ${size}px; line-height: 1.05; color: #fff; }`,
      `    #${key}-band { position: absolute; top: ${middle - 70}px; height: 146px; border-radius: 14px; background: ${theme.accent}; opacity: 0.22; transform-origin: left center; }`,
      `    #${key}-bandname { position: absolute; top: ${Math.round(middle + 100 + size * 1.5)}px; text-align: center; font-family: ${theme.handFont}; font-size: ${size}px; color: ${theme.accent}; }`,
      `    #${key}-label { position: absolute; left: 0; right: 0; top: ${Math.round(frame.height * 0.12)}px; text-align: center; font-family: ${theme.loudFont}; font-weight: 900; font-size: ${tall() ? 60 : 84}px; color: #fff; }`,
    ],
    html: `<div id="${key}-g">${g.label ? `<div id="${key}-label">${esc(g.label)}</div>` : ""}${
      g.band
        ? `<div id="${key}-band" style="left: ${x(g.band.from).toFixed(1)}px; width: ${(x(g.band.to) - x(g.band.from)).toFixed(1)}px"></div><div id="${key}-bandname" style="left: ${x(g.band.from).toFixed(1)}px; width: ${Math.max(x(g.band.to) - x(g.band.from), 10).toFixed(1)}px" data-layout-allow-overflow>${esc(g.band.label)}</div>`
        : ""
    }<div id="${key}-axis"></div><div class="${key}-end" style="left: ${left}px">${g.from}</div><div class="${key}-end" style="left: ${left + span}px">${g.to}</div>${g.points
      .map(
        (point, n) =>
          // Names alternate above and below the line, so neighbours do not collide.
          `<div class="${key}-dot" id="${key}-d${n}" style="left: ${x(point.at).toFixed(1)}px"></div><div class="${key}-name" id="${key}-n${n}" style="left: ${x(point.at).toFixed(1)}px; top: ${Math.round(n % 2 === 0 ? middle - 60 - size * 1.2 : middle + 90)}px" data-layout-allow-overlap>${esc(point.label)}</div>`,
      )
      .join("")}</div>`,
    moves: [
      `    tl.fromTo("#${key}-axis", { scaleX: 0 }, { scaleX: 1, duration: 0.45, ease: "power3.out" }, ${t(at)});`,
      ...g.points.flatMap((_, n) => [
        `    tl.fromTo("#${key}-d${n}", { scale: 0 }, { scale: 1, duration: 0.3, ease: "back.out(2.4)" }, ${t(at + first + n * gap)});`,
        `    tl.fromTo("#${key}-n${n}", { opacity: 0, y: ${n % 2 === 0 ? 20 : -20} }, { opacity: 1, y: 0, duration: 0.3, ease: "power3.out" }, ${t(at + first + 0.05 + n * gap)});`,
      ]),
      ...(g.band
        ? [
            `    tl.fromTo("#${key}-band", { scaleX: 0 }, { scaleX: 1, duration: 0.4, ease: "power3.out" }, ${t(at + first + g.points.length * gap)});`,
            `    tl.fromTo("#${key}-bandname", { opacity: 0 }, { opacity: 1, duration: 0.3 }, ${t(at + first + 0.1 + g.points.length * gap)});`,
          ]
        : []),
    ],
  };
}

function compare(
  g: Extract<Graphic, { kind: "compare" }>,
  key: string,
  frame: Frame,
  at: number,
  length: number,
  cue: Cue,
): Drawn {
  const most = Math.max(...g.bars.map((bar) => bar.value), 1e-9);
  const room = frame.width * (tall() ? 0.84 : 0.62);
  const size = tall() ? 46 : 60;
  // A short picture builds up faster, so every bar and its text are on screen before the cut.
  const first = Math.min(0.2, length * 0.1);
  const gap = Math.min(0.7, (length * 0.55) / g.bars.length);
  const lag = Math.min(0.3, gap * 0.5);
  g.bars.forEach((_, n) => cue(at + first + n * gap + lag + 0.1, "pop"));
  return {
    style: [
      `    #${key}-g { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: center; gap: ${tall() ? 50 : 60}px; padding: 0 ${Math.round(frame.width * 0.08)}px; background: ${theme.ground}; }`,
      `    .${key}-name { font-family: ${theme.loudFont}; font-weight: 900; font-size: ${Math.round(size * 0.7)}px; letter-spacing: 0.06em; color: ${theme.ink}; opacity: 0.7; margin-bottom: 12px; }`,
      `    .${key}-row { display: flex; align-items: center; gap: 28px; }`,
      `    .${key}-bar { height: ${tall() ? 80 : 110}px; border-radius: 14px; background: ${theme.ink}; transform-origin: left center; }`,
      `    .${key}-text { font-family: ${theme.loudFont}; font-weight: 900; font-size: ${size + 20}px; color: #fff; white-space: nowrap; }`,
    ],
    html: `<div id="${key}-g">${g.bars
      .map((bar, n) => {
        // A bar is never thinner than a sliver, so the smallest one is still seen.
        const width = Math.max(14, Math.round((bar.value / most) * room));
        const smallest = bar.value === Math.min(...g.bars.map((b) => b.value));
        return `<div><div class="${key}-name">${esc(bar.label.toUpperCase())}</div><div class="${key}-row"><div class="${key}-bar" id="${key}-b${n}" style="width: ${width}px;${smallest ? ` background: ${theme.accent};` : ""}"></div><div class="${key}-text" id="${key}-t${n}">${esc(bar.text)}</div></div></div>`;
      })
      .join("")}</div>`,
    moves: g.bars.flatMap((_, n) => [
      `    tl.fromTo("#${key}-b${n}", { scaleX: 0 }, { scaleX: 1, duration: ${t(Math.min(0.5, gap))}, ease: "power3.out" }, ${t(at + first + n * gap)});`,
      `    tl.fromTo("#${key}-t${n}", { opacity: 0, scale: 0.7 }, { opacity: 1, scale: 1, duration: 0.3, ease: "back.out(2.4)" }, ${t(at + first + lag + n * gap)});`,
    ]),
  };
}

function count(
  g: Extract<Graphic, { kind: "count" }>,
  key: string,
  frame: Frame,
  at: number,
  length: number,
  cue: Cue,
): Drawn {
  const text = `${g.prefix ?? ""}${number(g.to)}`;
  const size = Math.floor(
    Math.min(tall() ? 220 : 300, (frame.width * 0.86) / (text.length * 0.62)),
  );
  const run = Math.min(1.4, Math.max(0.5, length * 0.55));
  cue(at + run + 0.05, "pop");
  return {
    style: [
      `    #${key}-g { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; background: ${theme.ground}; }`,
      // Digits of one width, so the number does not shake while it counts.
      `    #${key}-n { font-family: ${theme.loudFont}; font-weight: 900; font-size: ${size}px; line-height: 1; color: #fff; font-variant-numeric: tabular-nums; }`,
      `    #${key}-u { font-family: ${theme.loudFont}; font-weight: 900; font-size: ${Math.round(size * 0.3)}px; letter-spacing: 0.1em; color: ${theme.accent}; }`,
    ],
    html: `<div id="${key}-g"><div id="${key}-n">${esc(text)}</div><div id="${key}-u">${esc(g.unit.toUpperCase())}</div></div>`,
    moves: [
      // The number on screen is a function of the time alone, so every frame renders the same.
      `    { const n = { v: 0 }; const el = document.querySelector("#${key}-n"); tl.fromTo(n, { v: 0 }, { v: ${g.to}, duration: ${t(run)}, ease: "power2.out", onUpdate: () => { el.textContent = ${JSON.stringify(g.prefix ?? "")} + Math.round(n.v).toLocaleString("en-US"); } }, ${t(at)}); }`,
      `    tl.fromTo("#${key}-n", { scale: 1 }, { scale: 1.08, duration: 0.18, yoyo: true, repeat: 1, ease: "power2.out" }, ${t(at + run)});`,
      `    tl.fromTo("#${key}-u", { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.3, ease: "power3.out" }, ${t(at + 0.2)});`,
    ],
  };
}

function logos(
  g: Extract<Graphic, { kind: "logos" }>,
  key: string,
  frame: Frame,
  at: number,
  length: number,
  cue: Cue,
  url: (path: string) => string,
): Drawn {
  const count = g.logos.length;
  // One logo is large, two stand beside each other, more become a wall.
  const columns = count <= 2 ? count : count <= 4 ? 2 : count <= 9 ? 3 : 4;
  const rows = Math.ceil(count / columns);
  const joined = count === 2 && g.joiner !== undefined;
  const room = { width: frame.width * 0.8, height: frame.height * (g.label ? 0.58 : 0.72) };
  const size = Math.floor(
    Math.min(count === 1 ? 460 : 340, room.width / columns - 60, room.height / rows - 40),
  );
  const gap = Math.min(0.35, (length * 0.6) / count);
  g.logos.forEach((_, n) => cue(at + 0.1 + n * gap + 0.12, "pop"));
  const cell = (path: string, n: number) =>
    `<div class="${key}-logo" id="${key}-l${n}"><img src="${url(path)}" alt="" /></div>`;
  return {
    style: [
      `    #${key}-g { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: ${tall() ? 40 : 56}px; background: radial-gradient(circle at 50% 45%, #232a35 0%, ${theme.ground} 62%); }`,
      `    #${key}-wall { display: grid; grid-template-columns: repeat(${joined ? 3 : columns}, auto); align-items: center; justify-items: center; gap: ${Math.round(size * 0.22)}px ${Math.round(size * 0.3)}px; }`,
      `    .${key}-logo { width: ${size}px; height: ${size}px; display: flex; align-items: center; justify-content: center; }`,
      `    .${key}-logo img { max-width: 100%; max-height: 100%; object-fit: contain; }`,
      `    #${key}-join { font-family: ${theme.loudFont}; font-weight: 900; font-size: ${Math.round(size * 0.42)}px; color: ${theme.accent}; }`,
      `    #${key}-label { font-family: ${theme.loudFont}; font-weight: 900; font-size: ${tall() ? 60 : 78}px; letter-spacing: 0.04em; color: #fff; text-align: center; }`,
    ],
    html: `<div id="${key}-g"><div id="${key}-wall">${
      joined
        ? `${cell(g.logos[0]!, 0)}<div id="${key}-join">${esc(g.joiner === "to" ? "\u2192" : g.joiner!.toUpperCase())}</div>${cell(g.logos[1]!, 1)}`
        : g.logos.map(cell).join("")
    }</div>${g.label ? `<div id="${key}-label">${esc(g.label.toUpperCase())}</div>` : ""}</div>`,
    moves: [
      ...g.logos.map(
        (_, n) =>
          `    tl.fromTo("#${key}-l${n}", { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 0.3, ease: "back.out(2.2)" }, ${t(at + 0.1 + n * gap)});`,
      ),
      ...(joined
        ? [
            `    tl.fromTo("#${key}-join", { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.25, ease: "back.out(2.4)" }, ${t(at + 0.1 + gap * 0.5)});`,
          ]
        : []),
      ...(g.label
        ? [
            `    tl.fromTo("#${key}-label", { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.3, ease: "power3.out" }, ${t(at + 0.15 + count * gap)});`,
          ]
        : []),
    ],
  };
}

function quote(
  g: Extract<Graphic, { kind: "quote" }>,
  key: string,
  frame: Frame,
  at: number,
  length: number,
): Drawn {
  const width = Math.round(frame.width * (tall() ? 0.88 : 0.72));
  // The card is set as large as its words allow.
  const size = Math.max(
    40,
    Math.min(
      tall() ? 60 : 78,
      Math.floor(Math.sqrt((width * frame.height * 0.42) / Math.max(g.text.length, 1) / 0.62)),
    ),
  );
  const found = g.mark ? g.text.indexOf(g.mark) : -1;
  const body =
    found < 0
      ? esc(g.text)
      : `${esc(g.text.slice(0, found))}<span id="${key}-mark">${esc(g.mark!)}</span>${esc(g.text.slice(found + g.mark!.length))}`;
  return {
    style: [
      `    #${key}-g { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 34px; background: ${theme.ground}; }`,
      `    #${key}-card { width: ${width}px; padding: ${Math.round(size * 0.9)}px ${Math.round(size * 1.1)}px; border-radius: 26px; background: #f4f1e8; color: #16181d; font-family: Georgia, "Times New Roman", serif; font-size: ${size}px; line-height: 1.32; box-shadow: 0 40px 110px rgba(0, 0, 0, 0.7); }`,
      // The marker fills from the left: the background grows, the words stay where they are.
      `    #${key}-mark { background-image: linear-gradient(#ffdd33, #ffdd33); background-repeat: no-repeat; background-size: 0% 100%; -webkit-box-decoration-break: clone; box-decoration-break: clone; }`,
      `    #${key}-by { width: ${width}px; text-align: right; font-family: ${theme.loudFont}; font-weight: 900; font-size: ${Math.round(size * 0.62)}px; letter-spacing: 0.06em; color: ${theme.accent}; }`,
    ],
    html: `<div id="${key}-g"><div id="${key}-card">\u201c${body}\u201d</div><div id="${key}-by">${esc(g.by.toUpperCase())}</div></div>`,
    moves: [
      `    tl.fromTo("#${key}-card", { opacity: 0, y: 40, rotation: -2 }, { opacity: 1, y: 0, rotation: 0, duration: 0.4, ease: "power3.out" }, ${t(at)});`,
      `    tl.fromTo("#${key}-by", { opacity: 0 }, { opacity: 1, duration: 0.3 }, ${t(at + 0.3)});`,
      ...(found < 0
        ? []
        : [
            `    tl.fromTo("#${key}-mark", { backgroundSize: "0% 100%" }, { backgroundSize: "100% 100%", duration: ${t(Math.min(0.6, length * 0.3))}, ease: "power2.out" }, ${t(at + Math.min(0.6, length * 0.3))});`,
          ]),
    ],
  };
}

/** A drawn picture for the frame of a cut that starts at `at` and lasts `length` seconds. */
export function drawGraphic(
  graphic: Graphic,
  key: string,
  frame: Frame,
  at: number,
  length: number,
  cue: Cue,
  url: (path: string) => string,
): Drawn {
  switch (graphic.kind) {
    case "grid":
      return grid(graphic, key, frame, at, length, cue);
    case "line":
      return line(graphic, key, frame, at, length, cue);
    case "compare":
      return compare(graphic, key, frame, at, length, cue);
    case "count":
      return count(graphic, key, frame, at, length, cue);
    case "logos":
      return logos(graphic, key, frame, at, length, cue, url);
    case "quote":
      return quote(graphic, key, frame, at, length);
  }
}
