// The program monitor: the whole video as one page the browser plays live.
// Every scene is on the page with its own timeline. A small clock decides which
// scene shows and where its timeline stands, and starts the voice and the sound
// effects at the right moments. Nothing is rendered, so it follows every edit.
import { existsSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { renderScene, splitOverlay } from "./build.ts";
import { boxStyle, cameraFileOf, cameraOf, splitBox } from "./camera.ts";
import { factsOf, seconds } from "./facts.ts";
import { dirOf } from "./pipeline.ts";
import { esc } from "./scenes/shared.ts";
import { placeSound } from "./sound.ts";
import { linesOf } from "./speech.ts";
import { paceOf, theme, withFormat, withHeight } from "./theme.ts";
import { plan } from "./timeline.ts";
import { scenesOf, type Video } from "./types.ts";
import { aspectOf, voiceClips, voiceOf } from "./voice.ts";

export interface Program {
  html: string;
  total: number;
  scenes: { start: number; duration: number; type: string }[];
  /** Voice clips and sound effects with the second they start at. */
  clips: {
    kind: "voice" | "sound" | "music";
    src: string;
    start: number;
    length: number;
    volume: number;
    rate: number;
    line?: number;
  }[];
}

// The camera picture of a recorded sentence, addressed like any other file of the video.
const cameraUrl = (name: string, recorded: string) => {
  const file = recorded ? cameraFileOf(recorded) : undefined;
  return file
    ? {
        camera: `/media/${name}/file/recorded/${basename(file)}?v=${Math.round(statSync(file).mtimeMs)}`,
      }
    : {};
};

const estimate = (say: string) => Math.max(1.2, say.trim().split(/\s+/).length / 2.7);

/** The live page, in the wide shape of the video or the tall shape of a Short. */
export const buildProgram = (name: string, video: Video, format: "wide" | "tall" = "wide") =>
  withFormat(format, () => program(name, video, format === "tall"));

async function program(name: string, video: Video, short: boolean): Promise<Program> {
  const dir = dirOf(name);
  const lines = linesOf(video);
  // A sentence without a voice still takes its place on the clock, at the length it will roughly have.
  const filmed = voiceClips(video, dir, lines, true);
  const voices = lines.map((line, n) => {
    const voice = voiceOf(dir, line);
    const scene = scenesOf(video)[line.scene]!;
    // Filmed footage is its own voice: no clip, and as long as the footage.
    if (scene.type === "clip" && scene.sound) return { src: "", length: filmed[n]!.length };
    return voice.source === "none"
      ? { src: "", length: estimate(line.say) }
      : {
          // A take recorded again has the same address. The time it was written makes it a new
          // one, so the browser does not play the take before it from its cache.
          src: `/media/${name}/clip/${voice.source}/${basename(voice.file, ".mp3")}?v=${Math.round(statSync(voice.file).mtimeMs)}`,
          ...factsOf(voice.file),
          ...cameraUrl(name, voice.source === "recorded" ? voice.file : ""),
        };
  });
  const plans = plan(
    lines,
    voices.map(({ src, ...facts }) => ({ file: src, ...facts })),
    paceOf(video),
  );

  const clips: Program["clips"] = [];
  let whooshes = 0;
  let line = 0;
  const parts: string[] = [];
  let cameraAny = false;
  for (const [index, scene] of scenesOf(video).entries()) {
    const scenePlan = plans[index]!;
    const id = `scene-${String(index + 1).padStart(2, "0")}`;
    // A Short with the camera on shows the scene in the upper half and you in the lower one, or
    // you over the whole picture.
    const camera = cameraOf(video, scene, scenePlan, short);
    const split = camera?.split ?? false;
    cameraAny ||= short && camera !== undefined;
    const room = split ? splitBox().top : theme.height;
    const composition = await withHeight(room, () =>
      renderScene(
        scene,
        scenePlan,
        id,
        {
          url: (path) => (existsSync(join(dir, path)) ? `/media/${name}/file/${path}` : ""),
          seconds: (path) => (existsSync(join(dir, path)) ? seconds(join(dir, path)) : 1),
          aspect: (path) => (existsSync(join(dir, path)) ? aspectOf(join(dir, path)) : 16 / 9),
        },
        (at, sound) => {
          if (video.sound === false || at >= scenePlan.duration - 0.2) return;
          const placed = placeSound(
            scenePlan.start + at,
            sound,
            sound === "whoosh" ? whooshes++ : 0,
          );
          clips.push({
            kind: "sound",
            src: `/media/_sfx/${placed.file}`,
            start: placed.start,
            length: placed.duration,
            volume: placed.volume,
            rate: placed.rate,
          });
        },
        video.style,
        scenesOf(video)[index + 1]?.into,
      ),
    );
    for (const beat of scenePlan.beats) {
      // A sentence without a voice is listed too, with no file, so the timeline can show the gap.
      clips.push({
        kind: "voice",
        src: beat.file,
        start: scenePlan.start + beat.at,
        length: beat.length,
        volume: 1,
        rate: 1,
        line,
      });
      line++;
    }
    // Scene scripts all declare the same names. A block keeps each one to itself.
    const inner = composition
      .replace(/^<template>/, "")
      .replace(/<\/template>\s*$/, "")
      .replace('url("assets/fonts/', 'url("/media/_fonts/')
      .replace("<script>", "<script>{")
      .replace("</script>", "}</script>");
    // The camera is dragged like a block. In a Short its place is fixed, so it stays put.
    const cameraHtml = camera
      ? `<div class="camera" ${short ? "" : 'data-place="camera" '}style="position: absolute; left: ${camera.box.left}px; top: ${camera.box.top}px; width: ${camera.box.width}px; height: ${camera.box.height}px; z-index: 4;">${camera.spans
          .map(
            (span) =>
              `<video class="cam" src="${span.file}" muted playsinline preload="auto" data-start="${span.start}" data-duration="${span.duration}" data-media-start="${span.from}" style="${boxStyle({ ...camera.box, left: 0, top: 0 })}"></video>`,
          )
          .join("")}</div>`
      : "";
    parts.push(
      `<section class="scene" data-scene="${index}" data-id="${id}"${split ? ` style="bottom: auto; height: ${room}px;"` : ""}>${inner}${cameraHtml}</section>`,
    );
  }

  const last = plans.at(-1);
  const total = last ? Math.round((last.start + last.duration) * 100) / 100 : 0;
  if (video.music && existsSync(join(dir, video.music.file))) {
    clips.push({
      kind: "music",
      src: `/media/${name}/file/${video.music.file}`,
      start: 0,
      length: total,
      volume: video.music.volume ?? 0.14,
      rate: 1,
    });
  }
  const scenes = scenesOf(video).map((scene, i) => ({
    start: plans[i]!.start,
    duration: plans[i]!.duration,
    type: scene.type,
  }));

  // A Short carries its title and the spoken sentence as a caption. The monitor shows them the same way.
  const starts = plans.flatMap((scenePlan) =>
    scenePlan.beats.map((beat) => scenePlan.start + beat.at),
  );
  const overlay = short
    ? `${cameraAny ? `<style>${splitOverlay()}</style>` : ""}<div id="short-title">${esc(video.title)}</div>${(video.captions === false ? [] : starts).map((start, n) => `<div class="caption" data-from="${Math.max(0, start - 0.1).toFixed(2)}" data-until="${(n + 1 < starts.length ? starts[n + 1]! - 0.1 : total).toFixed(2)}">${esc(lines[n]!.say)}</div>`).join("")}`
    : "";

  const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;700&family=Nunito:wght@900&family=Inter:wght@400;700&family=EB+Garamond:wght@400;700&display=swap" rel="stylesheet" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <script>window.__timelines = {};</script>
    <style>
      html, body { margin: 0; height: 100%; overflow: hidden; background: ${theme.ground}; }
      /* A drag or a right-click on the picture never selects its words: they are typed in the
         editor's own field over the picture. */
      body { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
      #stage { position: absolute; left: 0; top: 0; width: ${theme.width}px; height: ${theme.height}px; transform-origin: 0 0; }
      .scene { position: absolute; inset: 0; display: none; }
      #short-title { position: absolute; left: 80px; right: 80px; top: 170px; z-index: 5; text-align: center; font-family: ${theme.loudFont}; font-weight: 900; font-size: 60px; line-height: 1.1; color: ${theme.accent}; pointer-events: none; }
      .caption { position: absolute; left: 90px; right: 90px; top: ${Math.round(theme.height * 0.74)}px; z-index: 5; display: none; text-align: center; font-family: ${theme.loudFont}; font-weight: 900; font-size: 58px; line-height: 1.2; color: #fff; -webkit-text-stroke: 12px #000; paint-order: stroke fill; pointer-events: none; }
      /* While the picture stands still, anything you can edit shows on hover and when selected. */
      body.still [data-edit] { cursor: pointer; }
      body.still [data-edit]:hover { outline: calc(4px / var(--z, 1)) solid rgba(255, 107, 237, 0.55); outline-offset: calc(8px / var(--z, 1)); border-radius: 6px; }
      body.still [data-picked] { outline: calc(4px / var(--z, 1)) solid #ff6bed !important; outline-offset: calc(8px / var(--z, 1)); border-radius: 6px; }
      body.still svg text[data-edit]:hover { fill: #ff6bed; outline: none; }
      /* A block or an item of a canvas is grabbed and dragged; its frame carries the handles. */
      body.still [data-place] { cursor: grab; }
      body.still [data-place][data-picked] { outline: none !important; }
      body.tool .scene, body.tool [data-place] { cursor: crosshair; }
      /* The frame and its handles keep their size on the screen however far the picture is zoomed. */
      #sel { position: absolute; z-index: 50; display: none; box-sizing: border-box; border: calc(3px / var(--z, 1)) solid #ff6bed; border-radius: 4px; pointer-events: none; }
      #sel i { position: absolute; width: calc(30px / var(--z, 1)); height: calc(30px / var(--z, 1)); margin: calc(-15px / var(--z, 1)); box-sizing: border-box; border-radius: 50%; background: #fff; border: calc(5px / var(--z, 1)) solid #ff6bed; pointer-events: auto; cursor: nwse-resize; }
      #sel i[data-h="1,0"], #sel i[data-h="0,1"] { cursor: nesw-resize; }
      #sel i[data-h="start"], #sel i[data-h="end"] { cursor: move; }
      #sel i[data-h="turn"] { left: 50%; top: calc(-70px / var(--z, 1)); cursor: grab; background: #ff6bed; }
      /* A thing selected while it is hidden at the playhead (from the layers list) cannot be
         grabbed itself, so its dashed frame is what is dragged. */
      #sel.ghost { pointer-events: auto; cursor: move; background: rgba(255, 107, 237, 0.08); }
      /* The others selected with the picked thing get a frame each, without handles. */
      .also { position: absolute; z-index: 50; display: none; box-sizing: border-box; border: 3px solid #ff6bed; border-radius: 4px; pointer-events: none; }
      /* The line a dragged item snaps to. */
      .guide { position: absolute; z-index: 51; display: none; background: #ff6bed; pointer-events: none; }
      #rubber { position: absolute; z-index: 50; box-sizing: border-box; border: 4px dashed #ff6bed; pointer-events: none; }
      #rubber.marquee { border-width: 3px; background: rgba(255, 107, 237, 0.08); }
      #rubber.round { border-radius: 50%; }
      #rubber.stroke { height: 0; border-width: 4px 0 0; transform-origin: 0 0; }
      /* Space held, or the middle button: the pointer pans a zoomed-in picture. */
      body.pan, body.pan * { cursor: grab !important; }
      body.panning, body.panning * { cursor: grabbing !important; }
    </style>
  </head>
  <body class="still">
    <div id="stage">${parts.join("\n")}${overlay}</div>
    <script>
      const scenes = ${JSON.stringify(scenes)};
      const clips = ${JSON.stringify(clips)};
      const total = ${total};
      const stage = document.getElementById("stage");
      const sections = [...document.querySelectorAll(".scene")];
      const recordings = sections.map(section => [...section.querySelectorAll("video")]);
      const players = clips.map((clip) => {
        const audio = clip.src ? new Audio(clip.src) : new Audio();
        audio.preload = "auto";
        audio.volume = Math.min(1, clip.volume);
        audio.playbackRate = clip.rate;
        return audio;
      });
      let time = 0;
      let playing = false;
      let last = 0;
      let timers = [];
      const tell = (message) => parent.postMessage({ source: "sketchcast", ...message }, "*");
      // How the editor looks at the picture: how large, where 1 fits it in, and the point of the
      // picture (as shares of it) in the middle of the frame. Both frames are told the same.
      let view = { zoom: 1, x: 0.5, y: 0.5 };
      const scale = () => (window.innerWidth / ${theme.width}) * view.zoom;
      const fit = () => {
        const s = scale();
        const tx = window.innerWidth / 2 - view.x * ${theme.width} * s;
        const ty = window.innerHeight / 2 - view.y * ${theme.height} * s;
        stage.style.transform = "translate(" + tx + "px, " + ty + "px) scale(" + s + ")";
        stage.style.setProperty("--z", String(view.zoom));
      };

      // Shows the scene that is on at this second, with its timeline at the matching point.
      const captions = [...document.querySelectorAll(".caption")];
      function show(at) {
        captions.forEach((caption) => { caption.style.display = at >= Number(caption.dataset.from) && at < Number(caption.dataset.until) ? "block" : "none"; });
        scenes.forEach((scene, i) => {
          const on = at >= scene.start && (at < scene.start + scene.duration || i === scenes.length - 1);
          sections[i].style.display = on ? "block" : "none";
          if (on) window.__timelines[sections[i].dataset.id]?.pause(Math.min(scene.duration, Math.max(0, at - scene.start)));
          // A screen recording follows the clock too: it stands on the matching frame, or plays along.
          recordings[i].forEach((video) => {
            const rate = Number(video.dataset.playbackRate || 1);
            // A camera picture plays over its own stretch of the scene.
            const from = Number(video.dataset.start || 0);
            const inside = at - scene.start - from;
            const here = on && inside >= 0 && inside < Number(video.dataset.duration || Infinity);
            if (video.classList.contains("cam")) video.style.visibility = here ? "visible" : "hidden";
            const want = Number(video.dataset.mediaStart || 0) + Math.max(0, inside) * rate;
            video.playbackRate = rate;
            if (!here || !playing) {
              video.pause();
              if (here && Math.abs(video.currentTime - want) > 0.04) video.currentTime = want;
            } else {
              if (video.paused || Math.abs(video.currentTime - want) > 0.35) video.currentTime = want;
              if (video.paused) video.play().catch(() => {});
            }
          });
          // What has not come in yet, or has left, is not there to be clicked: it would catch the pointer meant for what is seen.
          if (on && !playing) sections[i].querySelectorAll("[data-place]").forEach((el) => {
            el.style.pointerEvents = el.firstElementChild && Number(getComputedStyle(el.firstElementChild).opacity) < 0.05 ? "none" : "";
          });
        });
        outline();
      }
      function silence() {
        timers.forEach(clearTimeout);
        timers = [];
        players.forEach(player => player.pause());
      }
      function sound(from) {
        silence();
        clips.forEach((clip, i) => {
          if (!clip.src || from >= clip.start + clip.length) return;
          timers.push(setTimeout(() => {
            players[i].currentTime = Math.max(0, from - clip.start) * clip.rate;
            players[i].play().catch(() => {});
          }, Math.max(0, clip.start - from) * 1000));
        });
      }
      function frame(now) {
        if (!playing) return;
        time = Math.min(total, time + (now - last) / 1000);
        last = now;
        show(time);
        tell({ type: "time", time });
        if (time >= total) return pause();
        requestAnimationFrame(frame);
      }
      function play() {
        if (time >= total) time = 0;
        playing = true;
        document.body.classList.remove("still");
        last = performance.now();
        sound(time);
        requestAnimationFrame(frame);
        tell({ type: "playing", playing: true });
      }
      function pause() {
        playing = false;
        document.body.classList.add("still");
        silence();
        show(time);
        tell({ type: "playing", playing: false });
      }

      addEventListener("message", ({ data }) => {
        // What a drag showed is the editor's to keep only while the picture stands where it was:
        // playing, a pause (also when a newer page takes over) and another second undo it.
        if (data.type === "play") { unhold(); play(); }
        if (data.type === "pause") { unhold(); pause(); }
        if (data.type === "seek") {
          const at = Math.min(total, Math.max(0, data.time));
          if (at !== time) unhold();
          time = at;
          show(time);
          if (playing) sound(time);
        }
        // The editor did not take up a drag of this thing: it goes back to where the page has it.
        if (data.type === "undo") { (data.places || []).forEach((place) => unhold(place)); outline(); }
        // A key pushed the selection: it shows at once and stays until the new page takes over.
        if (data.type === "nudge") {
          (data.places || []).forEach((place) => {
            const el = sections[data.scene]?.querySelector('[data-place="' + place + '"]');
            const host = el?.offsetParent;
            if (!host) return;
            const p = hold(el);
            p.x += data.dx * host.offsetWidth;
            p.y += data.dy * host.offsetHeight;
            paint(el, p);
          });
          outline();
        }
        // While on, a corner pulled is a recorded move that makes the thing larger from here on.
        // Answered once everything posted before it is done, so a new page is shown only when it
        // stands at the editor's playhead with the pick marked.
        if (data.type === "sync") tell({ type: "synced" });
        if (data.type === "pick") {
          document.querySelectorAll("[data-picked]").forEach(el => el.removeAttribute("data-picked"));
          const picked = data.edit ? sections[data.scene]?.querySelector('[data-edit="' + data.edit + '"]' + (data.line ? '[data-line="' + data.line + '"]' : "")) : null;
          picked?.setAttribute("data-picked", "");
          const also = (data.also || []).map((place) => sections[data.scene]?.querySelector('[data-place="' + place + '"]')).filter(Boolean);
          choose(picked?.closest("[data-place]") ?? null, also);
        }
        if (data.type === "view") {
          view = { zoom: data.zoom, x: data.x, y: data.y };
          fit();
          outline();
          document.body.classList.toggle("pan", space !== null && view.zoom > 1);
        }
        if (data.type === "tool") {
          tool = data.tool;
          document.body.classList.toggle("tool", tool !== "select");
        }
      });

      // Working on the picture by hand: a block or an item of a canvas is dragged to a new place,
      // an item is resized and turned by the handles of its frame, and a tool draws a new one.
      // The page only shows the drag; the editor hears what changed and builds the picture again.
      const tallView = ${short};
      let tool = "select";
      let chosen = null;
      // What is selected together with the chosen thing, each with a frame of its own.
      let others = [];
      const alsoFrames = [];
      let drag = null;
      // The click that ends a drag is not a pick of whatever ended up under the pointer.
      let swallow = false;
      const sel = document.createElement("div");
      sel.id = "sel";
      const rubber = document.createElement("div");
      rubber.id = "rubber";
      const [guideX, guideY] = [document.createElement("div"), document.createElement("div")];
      guideX.className = guideY.className = "guide";
      const CORNERS = '<i data-h="0,0" style="left:0;top:0"></i><i data-h="1,0" style="left:100%;top:0"></i><i data-h="0,1" style="left:0;top:100%"></i><i data-h="1,1" style="left:100%;top:100%"></i><i data-h="turn"></i>';
      const between = (el) => el.dataset.is === "line" || el.dataset.is === "arrow";
      // Where a line starts inside its box, as shares of it: its other end is the opposite corner.
      const startOf = (el) => (el.dataset.dir || "1,1").split(",").map((sign) => (Number(sign) > 0 ? 0 : 1));

      // What a drag shows of a thing until the editor has built the picture again: how far it was
      // pushed, turned and made larger, and its new box when a corner or an end changed it. It stays
      // after the pointer is let go, so the thing stands where it was dropped until a new page takes
      // over. Undoing it puts back the place the page has.
      const held = new Map();
      const STYLE = ["translate", "rotate", "scale", "left", "top", "width", "height"];
      function hold(el) {
        if (held.has(el)) return held.get(el);
        const svg = el.querySelector("svg");
        const { width, height } = layoutOf(el);
        const p = {
          x: 0, y: 0, turn: 0, scale: 1, box: null, ends: null,
          width, height, sized: el.style.width !== "", dir: el.dataset.dir,
          style: STYLE.map((name) => [name, el.style[name]]),
          fonts: [...el.querySelectorAll('[style*="font-size"]')].map((node) => [node, node.style.fontSize, parseFloat(node.style.fontSize)]),
          svg: svg && { node: svg, style: svg.getAttribute("style"), aspect: svg.getAttribute("preserveAspectRatio") },
        };
        held.set(el, p);
        return p;
      }
      function unhold(place) {
        held.forEach((p, el) => {
          if (place !== undefined && el.dataset.place !== place) return;
          held.delete(el);
          p.style.forEach(([name, value]) => { el.style[name] = value; });
          if (p.dir === undefined) delete el.dataset.dir;
          else el.dataset.dir = p.dir;
          p.fonts.forEach(([node, size]) => { node.style.fontSize = size; });
          if (p.svg) {
            if (p.svg.style === null) p.svg.node.removeAttribute("style");
            else p.svg.node.setAttribute("style", p.svg.style);
            if (p.svg.aspect === null) p.svg.node.removeAttribute("preserveAspectRatio");
            else p.svg.node.setAttribute("preserveAspectRatio", p.svg.aspect);
          }
          if (el === chosen && !others.length) sel.innerHTML = handlesOf(el);
        });
      }
      function paint(el, p) {
        // The turn and the scale shown here come before the timeline's own transform, which also
        // pushes the thing by (gx, gy): that push is turned and scaled with them, so it is put back.
        const [gx, gy] = [Number(gsap.getProperty(el, "x")) || 0, Number(gsap.getProperty(el, "y")) || 0];
        const rad = (p.turn * Math.PI) / 180;
        const tx = gx + p.x - p.scale * (gx * Math.cos(rad) - gy * Math.sin(rad));
        const ty = gy + p.y - p.scale * (gx * Math.sin(rad) + gy * Math.cos(rad));
        Object.assign(el.style, { translate: tx + "px " + ty + "px", rotate: p.turn + "deg", scale: String(p.scale) });
        if (!p.box) return;
        Object.assign(el.style, { left: p.box.left + "px", top: p.box.top + "px", height: p.box.height + "px" });
        // Words and code take the width their letters need.
        if (p.sized) el.style.width = p.box.width + "px";
        if (p.ends && p.svg) {
          // A line is drawn once, from one corner of its first box to the other. It is turned and
          // scaled so its ends land on the new ones, which keeps the arrowhead in shape.
          const [sx, sy] = (p.dir || "1,1").split(",").map((sign) => (Number(sign) > 0 ? 0 : 1));
          const a = [sx * p.width, sy * p.height];
          const was = [(1 - 2 * sx) * p.width, (1 - 2 * sy) * p.height];
          const now = [p.ends.b[0] - p.ends.a[0], p.ends.b[1] - p.ends.a[1]];
          const grow = Math.hypot(now[0], now[1]) / (Math.hypot(was[0], was[1]) || 1);
          const turn = Math.atan2(now[1], now[0]) - Math.atan2(was[1], was[0]);
          Object.assign(p.svg.node.style, { transformOrigin: "0 0", transform: "translate(" + p.ends.a[0] + "px, " + p.ends.a[1] + "px) rotate(" + turn + "rad) scale(" + grow + ") translate(" + -a[0] + "px, " + -a[1] + "px)" });
          return;
        }
        // A shape stretches with its box, and its words grow with it, about as the build fits them.
        if (p.svg) {
          p.svg.node.setAttribute("preserveAspectRatio", "none");
          Object.assign(p.svg.node.style, { width: "100%", height: "100%" });
        }
        const high = p.box.height / (p.height || 1);
        const wide = p.sized ? p.box.width / (p.width || 1) : high;
        const most = (64 * (el.offsetParent?.offsetWidth || 1920)) / 1920;
        p.fonts.forEach(([node, , size]) => {
          const label = [...node.classList].some((name) => name.endsWith("-label"));
          node.style.fontSize = (label ? Math.min(Math.max(most, size), size * Math.min(wide, high)) : size * high) + "px";
        });
      }
      // Where the layout puts an element, from its own style when it has one: the offsets are whole pixels.
      const layoutOf = (el) => ({
        left: parseFloat(el.style.left) || el.offsetLeft,
        top: parseFloat(el.style.top) || el.offsetTop,
        width: parseFloat(el.style.width) || el.offsetWidth,
        height: parseFloat(el.style.height) || el.offsetHeight,
      });
      // An element in the pixels of the element it is placed in, with what its timeline and a drag did to it.
      const boxOf = (el) => {
        const p = held.get(el);
        const layout = layoutOf(el);
        return {
          left: layout.left + (Number(gsap.getProperty(el, "x")) || 0) + (p?.x ?? 0),
          top: layout.top + (Number(gsap.getProperty(el, "y")) || 0) + (p?.y ?? 0),
          width: layout.width,
          height: layout.height,
          turn: (Number(gsap.getProperty(el, "rotation")) || 0) + (p?.turn ?? 0),
          scale: (Number(gsap.getProperty(el, "scaleX")) || 1) * (p?.scale ?? 1),
        };
      };
      // Screen pixels per pixel of the host, which the picture's own scale and the slow push-in change.
      const ratioOf = (host) => host.getBoundingClientRect().width / host.offsetWidth || 1;
      function frameAt(frame, el, host) {
        if (frame.parentNode !== host) host.appendChild(frame);
        const box = boxOf(el);
        Object.assign(frame.style, { display: "block", left: box.left + "px", top: box.top + "px", width: box.width + "px", height: box.height + "px", transform: "rotate(" + box.turn + "deg) scale(" + box.scale + ")" });
      }
      function outline() {
        const host = chosen?.isConnected ? chosen.offsetParent : null;
        const hidden = !host || playing || chosen.closest(".scene").style.display === "none";
        if (hidden) sel.style.display = "none";
        else frameAt(sel, chosen, host);
        const ghost = !hidden && chosen.style.pointerEvents === "none";
        sel.classList.toggle("ghost", ghost);
        sel.style.borderStyle = ghost || (chosen?.dataset.place.startsWith("item:") && between(chosen)) ? "dashed" : "solid";
        while (alsoFrames.length < others.length) {
          const frame = document.createElement("div");
          frame.className = "also";
          alsoFrames.push(frame);
        }
        alsoFrames.forEach((frame, n) => {
          const el = others[n];
          const at = !hidden && el?.isConnected ? el.offsetParent : null;
          if (at) frameAt(frame, el, at);
          else frame.style.display = "none";
        });
      }
      // The handles of a frame: the corners and the turn of an item, the two ends of a line.
      function handlesOf(el) {
        if (!el?.dataset.place.startsWith("item:")) return "";
        if (!between(el)) return CORNERS;
        const [sx, sy] = startOf(el);
        return '<i data-h="start" style="left:' + sx * 100 + '%;top:' + sy * 100 + '%"></i><i data-h="end" style="left:' + (1 - sx) * 100 + '%;top:' + (1 - sy) * 100 + '%"></i>';
      }
      // Picks a thing, with the others selected along with it. Handles show only on one alone.
      function choose(el, also) {
        if (also !== undefined) others = also.filter((each) => each && each !== el);
        const many = others.length > 0;
        if (el !== chosen || many !== (sel.dataset.many === "1")) {
          chosen = el;
          sel.dataset.many = many ? "1" : "";
          sel.innerHTML = many ? "" : handlesOf(el);
        }
        outline();
      }
      // What a dragged selection snaps to: the edges and the middle of every other item that can
      // be seen on the board, and of the board itself, as lines in the pixels of the board.
      function snapLinesOf(els, host) {
        const boxes = els.map(boxOf);
        const left = Math.min(...boxes.map((box) => box.left));
        const top = Math.min(...boxes.map((box) => box.top));
        const right = Math.max(...boxes.map((box) => box.left + box.width));
        const bottom = Math.max(...boxes.map((box) => box.top + box.height));
        const xs = [0, host.offsetWidth / 2, host.offsetWidth];
        const ys = [0, host.offsetHeight / 2, host.offsetHeight];
        [...host.children].forEach((other) => {
          if (!other.dataset?.place?.startsWith("item:") || els.includes(other) || other.style.pointerEvents === "none") return;
          const box = boxOf(other);
          xs.push(box.left, box.left + box.width / 2, box.left + box.width);
          ys.push(box.top, box.top + box.height / 2, box.top + box.height);
        });
        return { box: { left, top, width: right - left, height: bottom - top }, xs, ys };
      }
      // How far to push a selection moved by (mx, my) so its nearest edge or middle lies on a line,
      // and which lines it then lies on.
      function snap(lines, mx, my, near) {
        const best = (edges, candidates) => {
          let found = null;
          for (const edge of edges) for (const line of candidates) {
            const d = line - edge;
            if (Math.abs(d) <= near && (found === null || Math.abs(d) < Math.abs(found.d))) found = { d, line };
          }
          return found;
        };
        const box = lines.box;
        const x = best([box.left + mx, box.left + box.width / 2 + mx, box.left + box.width + mx], lines.xs);
        const y = best([box.top + my, box.top + box.height / 2 + my, box.top + box.height + my], lines.ys);
        return { dx: x?.d ?? 0, dy: y?.d ?? 0, x: x?.line, y: y?.line };
      }
      function guides(host, snapped, thick) {
        [[guideX, snapped?.x], [guideY, snapped?.y]].forEach(([guide, at], n) => {
          if (at === undefined) {
            guide.style.display = "none";
            return;
          }
          if (guide.parentNode !== host) host.appendChild(guide);
          Object.assign(guide.style, n === 0
            ? { display: "block", left: at - thick / 2 + "px", top: "0", width: thick + "px", height: host.offsetHeight + "px" }
            : { display: "block", left: "0", top: at - thick / 2 + "px", width: host.offsetWidth + "px", height: thick + "px" });
        });
      }
      // A straight stroke from one point of the host to another, shown while it is drawn.
      function stroke(x1, y1, x2, y2) {
        rubber.className = "stroke";
        Object.assign(rubber.style, { left: x1 + "px", top: y1 + "px", width: Math.hypot(x2 - x1, y2 - y1) + "px", height: "0", transform: "rotate(" + Math.atan2(y2 - y1, x2 - x1) + "rad)" });
      }
      function settle() {
        drag = null;
        document.body.classList.remove("panning");
        rubber.remove();
        guides(null, null, 0);
      }
      // A zoomed-in picture is moved along by a drag with Space held or with the middle button.
      let space = null;
      addEventListener("pointerdown", (event) => {
        swallow = false;
        if (event.button === 0 || event.button === 1) tell({ type: "pressed" });
        if ((event.button === 1 || (event.button === 0 && space !== null)) && view.zoom > 1) {
          if (space !== null) space.used = true;
          drag = { kind: "pan", x0: event.clientX, y0: event.clientY, moved: true };
          document.body.classList.add("panning");
          event.preventDefault();
          return;
        }
        if (playing || event.button !== 0) return;
        const section = event.target.closest(".scene");
        if (!section) return;
        const scene = Number(section.dataset.scene);
        const start = { x0: event.clientX, y0: event.clientY, moved: false, scene };
        const board = section.querySelector("[data-board]");
        const handle = event.target.closest("#sel i");
        if (tool !== "select" && board) {
          drag = { ...start, kind: "draw", host: board, points: [[event.clientX, event.clientY]] };
          board.appendChild(rubber);
          rubber.className = tool === "ellipse" ? "round" : "";
          Object.assign(rubber.style, { width: "0", height: "0", transform: "" });
          event.preventDefault();
        } else if (handle && chosen) {
          const center = sel.getBoundingClientRect();
          drag = { ...start, kind: handle.dataset.h === "turn" ? "turn" : "size", h: handle.dataset.h, el: chosen, host: chosen.offsetParent, box: boxOf(chosen), cx: center.left + center.width / 2, cy: center.top + center.height / 2 };
          event.preventDefault();
        } else {
          const el = event.target.closest("#sel") ? chosen : event.target.closest("[data-place]");
          // A tall picture stacks its blocks, so there a block stays where the layout puts it.
          const movable = el && !(tallView && el.dataset.place.startsWith("block:"));
          const group = movable && others.length && (el === chosen || others.includes(el)) ? [chosen, ...others] : null;
          if (event.shiftKey) {
            // Shift adds a thing or takes it out when the click arrives; on an empty board it
            // draws a box that adds what it touches.
            event.preventDefault();
            if (!el && board) drag = { ...start, kind: "marquee", host: board, shift: true };
          } else if (group) {
            // Something of a selection drags all of it along.
            drag = { ...start, kind: "move", el, els: group, host: el.offsetParent };
          } else {
            choose(el, []);
            if (movable) drag = { ...start, kind: "move", el, els: [el], host: el.offsetParent };
            else if (!el && board) {
              drag = { ...start, kind: "marquee", host: board, shift: false };
              event.preventDefault();
            }
          }
        }
      });
      addEventListener("pointermove", (event) => {
        if (!drag) return;
        if (drag.kind === "pan") {
          tell({ type: "pan", dx: (event.clientX - drag.x0) / window.innerWidth, dy: (event.clientY - drag.y0) / window.innerHeight });
          [drag.x0, drag.y0] = [event.clientX, event.clientY];
          return;
        }
        const [dx, dy] = [event.clientX - drag.x0, event.clientY - drag.y0];
        if (!drag.moved && Math.hypot(dx, dy) < 4) return;
        if (!drag.moved && drag.el) {
          // What the thing showed when the drag began, which may be what an earlier drag left.
          const p = hold(drag.el);
          drag.from = { x: p.x, y: p.y, turn: p.turn, scale: p.scale };
          drag.layout = layoutOf(drag.el);
        }
        if (!drag.moved && drag.kind === "move") {
          drag.froms = drag.els.map((el) => { const p = hold(el); return { x: p.x, y: p.y }; });
          // Only items of a canvas snap; blocks stand where their layout puts them.
          drag.lines = drag.els.every((el) => el.dataset.place.startsWith("item:")) ? snapLinesOf(drag.els, drag.host) : null;
        }
        drag.moved = true;
        const k = ratioOf(drag.host);
        if (drag.kind === "move") {
          // Alt or Cmd held moves freely.
          const snapped = drag.lines && !event.altKey && !event.metaKey ? snap(drag.lines, dx / k, dy / k, 6 / k) : null;
          drag.by = [dx / k + (snapped?.dx ?? 0), dy / k + (snapped?.dy ?? 0)];
          guides(drag.host, snapped, 2 / k);
          drag.els.forEach((el, n) => {
            const q = hold(el);
            Object.assign(q, { x: drag.froms[n].x + drag.by[0], y: drag.froms[n].y + drag.by[1] });
            paint(el, q);
          });
          outline();
        }
        const p = drag.kind !== "move" && drag.el && hold(drag.el);
        if (drag.kind === "turn") {
          const angle = (x, y) => (Math.atan2(y - drag.cy, x - drag.cx) * 180) / Math.PI;
          drag.turn = Math.round(angle(event.clientX, event.clientY) - angle(drag.x0, drag.y0));
          p.turn = drag.from.turn + drag.turn;
        }
        if (drag.kind === "size") {
          // The pointer's way in the item's own frame, which may be turned and scaled.
          const turn = (-drag.box.turn * Math.PI) / 180;
          const lx = ((dx * Math.cos(turn) - dy * Math.sin(turn)) / k) / drag.box.scale;
          const ly = ((dx * Math.sin(turn) + dy * Math.cos(turn)) / k) / drag.box.scale;
          const [box, layout] = [drag.box, drag.layout];
          if (drag.h === "start" || drag.h === "end") {
            const [sx, sy] = startOf(drag.el);
            const a = [sx * layout.width, sy * layout.height];
            const b = [(1 - sx) * layout.width, (1 - sy) * layout.height];
            drag.change = drag.h === "start" ? { dx: lx, dy: ly, dw: -lx, dh: -ly } : { dx: 0, dy: 0, dw: lx, dh: ly };
            if (drag.h === "start") { a[0] += lx; a[1] += ly; } else { b[0] += lx; b[1] += ly; }
            const [x0, y0] = [Math.min(a[0], b[0]), Math.min(a[1], b[1])];
            p.box = { left: layout.left + x0, top: layout.top + y0, width: Math.max(2, Math.abs(b[0] - a[0])), height: Math.max(2, Math.abs(b[1] - a[1])) };
            p.ends = { a: [a[0] - x0, a[1] - y0], b: [b[0] - x0, b[1] - y0] };
            // The line's box now starts at another corner when an end was pulled past the other.
            const dir = (b[0] >= a[0] ? 1 : -1) + "," + (b[1] >= a[1] ? 1 : -1);
            if (dir !== (drag.el.dataset.dir || "1,1")) {
              drag.el.dataset.dir = dir;
              sel.innerHTML = handlesOf(drag.el);
            }
          } else {
            const [hx, hy] = drag.h.split(",").map(Number);
            const change = { dx: hx ? 0 : lx, dy: hy ? 0 : ly, dw: hx ? lx : -lx, dh: hy ? ly : -ly };
            // A frame never turns inside out.
            if (box.width + change.dw < 12) { change.dw = 12 - box.width; if (!hx) change.dx = -change.dw; }
            if (box.height + change.dh < 12) { change.dh = 12 - box.height; if (!hy) change.dy = -change.dh; }
            // A turned frame turns around its middle, so the corner across from the pointer stays put only when the frame is pushed along.
            const rad = (box.turn * Math.PI) / 180;
            const [ox, oy] = [((hx ? 1 : -1) * change.dw) / 2, ((hy ? 1 : -1) * change.dh) / 2];
            change.dx = (ox * Math.cos(rad) - oy * Math.sin(rad)) * box.scale - change.dw / 2;
            change.dy = (ox * Math.sin(rad) + oy * Math.cos(rad)) * box.scale - change.dh / 2;
            drag.change = change;
            p.box = { left: layout.left + change.dx, top: layout.top + change.dy, width: layout.width + change.dw, height: layout.height + change.dh };
          }
        }
        if (p) {
          paint(drag.el, p);
          outline();
        }
        if (drag.kind === "marquee" && rubber.parentNode !== drag.host) {
          drag.host.appendChild(rubber);
          rubber.className = "marquee";
          Object.assign(rubber.style, { transform: "" });
        }
        if (drag.kind === "draw" || drag.kind === "marquee") {
          const at = drag.host.getBoundingClientRect();
          const [x1, y1, x2, y2] = [(drag.x0 - at.left) / k, (drag.y0 - at.top) / k, (event.clientX - at.left) / k, (event.clientY - at.top) / k];
          // Only a drawn stroke keeps the points the pointer went through; a marquee has none.
          if (drag.kind === "draw") drag.points.push([event.clientX, event.clientY]);
          if (drag.kind === "draw" && (tool === "line" || tool === "arrow")) stroke(x1, y1, x2, y2);
          else Object.assign(rubber.style, { left: Math.min(x1, x2) + "px", top: Math.min(y1, y2) + "px", width: Math.abs(x2 - x1) + "px", height: Math.abs(y2 - y1) + "px" });
        }
      });
      addEventListener("pointerup", (event) => {
        const done = drag;
        if (!done) return;
        settle();
        // The click that ends a pan picks nothing.
        if (done.kind === "pan") { swallow = true; return; }
        const k = ratioOf(done.host);
        const [w, h] = [done.host.offsetWidth * k, done.host.offsetHeight * k];
        const [dx, dy] = [event.clientX - done.x0, event.clientY - done.y0];
        if (done.kind === "draw") {
          const at = done.host.getBoundingClientRect();
          const line = tool === "line" || tool === "arrow";
          let shape = { x: (done.x0 - at.left) / w, y: (done.y0 - at.top) / h, w: done.moved ? dx / w : 0, h: done.moved ? dy / h : 0 };
          if (tool === "pen") {
            if (done.points.length < 3) return;
            const xs = done.points.map((point) => point[0]);
            const ys = done.points.map((point) => point[1]);
            const [left, top] = [Math.min(...xs), Math.min(...ys)];
            const [wide, high] = [Math.max(8, Math.max(...xs) - left), Math.max(8, Math.max(...ys) - top)];
            // A stroke keeps at most forty of the points the pointer went through.
            const every = Math.ceil(done.points.length / 40);
            const kept = done.points.filter((_, n) => n % every === 0 || n === done.points.length - 1);
            shape = { x: (left - at.left) / w, y: (top - at.top) / h, w: wide / w, h: high / h, points: kept.flatMap((point) => [(point[0] - left) / wide, (point[1] - top) / high]) };
          } else if (!line && done.moved) {
            shape = { x: Math.min(shape.x, shape.x + shape.w), y: Math.min(shape.y, shape.y + shape.h), w: Math.abs(shape.w), h: Math.abs(shape.h) };
          }
          // Where the board is, so a text placed on it opens for typing right there.
          tell({ type: "drew", scene: done.scene, is: tool, ...shape, board: { left: at.left, top: at.top, width: w, height: h } });
          return;
        }
        if (!done.moved) return;
        swallow = true;
        if (done.kind === "marquee") {
          // Everything the box touches that can be seen, and so clicked.
          const [x1, x2] = [Math.min(done.x0, event.clientX), Math.max(done.x0, event.clientX)];
          const [y1, y2] = [Math.min(done.y0, event.clientY), Math.max(done.y0, event.clientY)];
          const places = [...sections[done.scene].querySelectorAll("[data-place]")]
            .filter((el) => el.style.pointerEvents !== "none")
            .filter((el) => {
              const box = el.getBoundingClientRect();
              return box.width + box.height > 0 && box.right >= x1 && box.left <= x2 && box.bottom >= y1 && box.top <= y2;
            })
            .map((el) => el.dataset.place);
          tell({ type: "marqueed", scene: done.scene, places, shift: done.shift });
          return;
        }
        const place = done.el.dataset.place;
        const share = (change) => ({ dx: (change.dx * k) / w, dy: (change.dy * k) / h, dw: (change.dw * k) / w, dh: (change.dh * k) / h });
        // The snapped push, in shares of the board. Everything moved together is one report.
        if (done.kind === "move") tell({ type: "placed", scene: done.scene, place, places: done.els.map((el) => el.dataset.place), dx: done.by[0] / done.host.offsetWidth, dy: done.by[1] / done.host.offsetHeight, dw: 0, dh: 0, turn: 0 });
        if (done.kind === "turn" && done.turn) tell({ type: "placed", scene: done.scene, place, dx: 0, dy: 0, dw: 0, dh: 0, turn: done.turn });
        if (done.kind === "size" && done.change) tell({ type: "placed", scene: done.scene, place, ...share(done.change), turn: 0 });
        // The thing dragged stays picked. The editor hears of it when it had not picked it yet, so
        // the new page marks it too.
        const picked = document.querySelector("[data-picked]");
        if (done.kind === "move" && done.els.length > 1) return;
        if (!picked || !done.el.contains(picked)) tell({ type: "click", scene: done.scene, edit: done.el.dataset.edit, alt: false });
      });
      addEventListener("pointercancel", settle);
      // An entrance dragged from the editor's palette lands on the thing under the pointer. A
      // picture from its media panel lands anywhere on a whiteboard, at the point it is let go.
      const ENTRANCE = "application/x-sketchcast-entrance";
      const PICTURE = "application/x-sketchcast-picture";
      const boardUnder = (event) => event.target.closest?.(".scene")?.querySelector("[data-board]");
      addEventListener("dragover", (event) => {
        const types = event.dataTransfer?.types ?? [];
        if (types.includes(ENTRANCE) || (types.includes(PICTURE) && boardUnder(event))) event.preventDefault();
      });
      addEventListener("drop", (event) => {
        const picture = event.dataTransfer?.getData(PICTURE);
        const board = picture && boardUnder(event);
        if (!board) return;
        event.preventDefault();
        const at = board.getBoundingClientRect();
        tell({ type: "droppedPicture", scene: Number(board.closest(".scene").dataset.scene), x: (event.clientX - at.left) / at.width, y: (event.clientY - at.top) / at.height, picture });
      });
      addEventListener("drop", (event) => {
        const how = event.dataTransfer?.getData(ENTRANCE);
        const el = event.target.closest?.("#sel") ? chosen : event.target.closest?.("[data-place]");
        if (!how || !el) return;
        event.preventDefault();
        tell({ type: "dropped", scene: Number(el.closest(".scene").dataset.scene), place: el.dataset.place, how });
      });

      // A click on the picture says which field of the script is under the pointer, and where it is.
      function report(type, event) {
        if (type === "click" && swallow) {
          swallow = false;
          return;
        }
        if (playing || tool !== "select") return;
        // A click on the frame or its handles is one on the thing it frames.
        const hit = event.target.closest?.("#sel") && chosen ? chosen : event.target;
        const target = hit.closest("[data-edit]");
        const section = hit.closest(".scene");
        if (!section) return;
        tell({ type, scene: Number(section.dataset.scene), ...fieldAt(target, section), alt: event.altKey, shift: event.shiftKey });
      }
      // The field an element of the picture stands for, where it shows and how large its letters are.
      function fieldAt(target, section) {
        if (!target) return { size: 0 };
        // Words split over several lines, like a statement's, are one field: its box holds them all.
        const parts = !target.dataset.line
          ? [...section.querySelectorAll('[data-edit="' + target.dataset.edit + '"]')].filter((el) => !el.dataset.line && el.getClientRects().length)
          : [];
        const rects = (parts.length > 1 ? parts : [target]).map((el) => el.getBoundingClientRect());
        const box = { left: Math.min(...rects.map((r) => r.left)), top: Math.min(...rects.map((r) => r.top)), right: Math.max(...rects.map((r) => r.right)), bottom: Math.max(...rects.map((r) => r.bottom)) };
        return {
          edit: target.dataset.edit,
          line: target.dataset.line ? Number(target.dataset.line) : undefined,
          box: { left: box.left, top: box.top, width: box.right - box.left, height: box.bottom - box.top },
          size: parseFloat(getComputedStyle(target).fontSize) * scale(),
        };
      }
      addEventListener("click", event => report("click", event));
      addEventListener("dblclick", event => report("dblclick", event));
      // The browser's own menu never shows on the picture. A right-click on a thing, or on an empty
      // whiteboard, asks the editor for its menu at the pointer, with the words it would edit.
      addEventListener("contextmenu", (event) => {
        event.preventDefault();
        const section = event.target.closest?.(".scene");
        if (playing || !section) return;
        const framed = event.target.closest("#sel") && chosen;
        const el = framed ? chosen : event.target.closest("[data-place]");
        if (!el && !section.querySelector("[data-board]")) return;
        const inner = framed ? null : event.target.closest("[data-edit]");
        const words = el && (inner && inner !== el && el.contains(inner) ? inner : el.querySelector('[data-edit^="' + el.dataset.edit + ':"]') || el);
        tell({ type: "contextmenu", scene: Number(section.dataset.scene), place: el?.dataset.place, text: words ? fieldAt(words, section) : undefined, x: event.clientX, y: event.clientY });
      });
      // The wheel zooms with Ctrl or Cmd held (a pinch on a trackpad sends that too) and moves a
      // zoomed-in picture along. The editor works out the view and tells both frames.
      addEventListener("wheel", (event) => {
        const zooming = event.ctrlKey || event.metaKey;
        if (zooming || view.zoom > 1) event.preventDefault();
        const line = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
        tell({ type: "wheel", zoom: zooming, x: event.clientX / window.innerWidth, y: event.clientY / window.innerHeight, dx: event.deltaX * line, dy: event.deltaY * line, width: window.innerWidth, height: window.innerHeight });
      }, { passive: false });
      // Keys belong to the editor, also while the pointer is over the picture.
      const tellKey = (event) => tell({ type: "key", key: event.key, code: event.code, shiftKey: event.shiftKey, metaKey: event.metaKey, ctrlKey: event.ctrlKey, altKey: event.altKey });
      addEventListener("keydown", (event) => {
        if ([" ", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) event.preventDefault();
        // Duplicating, selecting all, the order and the zoom are the editor's, not the browser's
        // bookmark, history or page zoom.
        if ((event.metaKey || event.ctrlKey) && ["d", "a", "[", "]", "{", "}", "=", "+", "-", "_", "0"].includes(event.key.toLowerCase())) event.preventDefault();
        // While the picture is zoomed in, Space held moves it with the pointer. Let go without a
        // drag, it plays as usual.
        if (event.key === " " && !event.metaKey && !event.ctrlKey && !event.altKey && view.zoom > 1) {
          if (space === null) space = { used: false };
          document.body.classList.add("pan");
          return;
        }
        tellKey(event);
      });
      addEventListener("keyup", (event) => {
        if (event.key !== " " || space === null) return;
        const used = space.used;
        space = null;
        document.body.classList.remove("pan");
        if (!used) tellKey(event);
      });
      // For checking playback from outside: where the clock is and what each player is doing.
      window.__program = { get time() { return time; }, get playing() { return playing; }, clips, players, scenes };
      addEventListener("resize", () => { fit(); });
      fit();
      show(0);
      // What reads the layout while it plays, like the words of a shift, is placed again once the
      // fonts have come: a timeline renders only when its second changes, so it is moved a
      // thousandth of a second and back.
      document.fonts.ready.then(() => {
        scenes.forEach((scene, i) => {
          const tl = sections[i].style.display === "block" ? window.__timelines[sections[i].dataset.id] : undefined;
          if (tl) { const at = tl.time(); tl.pause(at + 0.001).pause(at); }
        });
        tell({ type: "ready", total });
      });
    </script>
  </body>
</html>`;
  return { html, total, scenes, clips };
}
