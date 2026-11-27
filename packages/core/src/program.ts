// The program monitor: the whole video as one page the browser plays live.
// Every scene is on the page with its own timeline. A small clock decides which
// scene shows and where its timeline stands, and starts the voice and the sound
// effects at the right moments. Nothing is rendered, so it follows every edit.
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { renderScene } from "./build.ts";
import { dirOf } from "./pipeline.ts";
import { esc } from "./scenes/shared.ts";
import { placeSound } from "./sound.ts";
import { linesOf } from "./speech.ts";
import { paceOf, theme, withFormat } from "./theme.ts";
import { plan } from "./timeline.ts";
import { scenesOf, type Video } from "./types.ts";
import { aspectOf, seconds, voiceClips, voiceOf } from "./voice.ts";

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
          src: `/media/${name}/clip/${voice.source}/${voice.source === "recorded" ? line.sayHash : line.hash}?v=${Math.round(statSync(voice.file).mtimeMs)}`,
          length: seconds(voice.file),
        };
  });
  const plans = plan(
    lines,
    voices.map((voice) => ({ file: voice.src, length: voice.length })),
    paceOf(video),
  );

  const clips: Program["clips"] = [];
  let whooshes = 0;
  let line = 0;
  const parts: string[] = [];
  for (const [index, scene] of scenesOf(video).entries()) {
    const scenePlan = plans[index]!;
    const id = `scene-${String(index + 1).padStart(2, "0")}`;
    const composition = await renderScene(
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
        const placed = placeSound(scenePlan.start + at, sound, sound === "whoosh" ? whooshes++ : 0);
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
    parts.push(`<section class="scene" data-scene="${index}" data-id="${id}">${inner}</section>`);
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
    ? `<div id="short-title">${esc(video.title)}</div>${starts.map((start, n) => `<div class="caption" data-from="${Math.max(0, start - 0.1).toFixed(2)}" data-until="${(n + 1 < starts.length ? starts[n + 1]! - 0.1 : total).toFixed(2)}">${esc(lines[n]!.say)}</div>`).join("")}`
    : "";

  const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;700&family=Nunito:wght@900&display=swap" rel="stylesheet" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <script>window.__timelines = {};</script>
    <style>
      html, body { margin: 0; height: 100%; overflow: hidden; background: ${theme.ground}; }
      #stage { position: absolute; left: 0; top: 0; width: ${theme.width}px; height: ${theme.height}px; transform-origin: 0 0; }
      .scene { position: absolute; inset: 0; display: none; }
      #short-title { position: absolute; left: 80px; right: 80px; top: 170px; z-index: 5; text-align: center; font-family: ${theme.loudFont}; font-weight: 900; font-size: 60px; line-height: 1.1; color: ${theme.accent}; pointer-events: none; }
      .caption { position: absolute; left: 90px; right: 90px; top: ${Math.round(theme.height * 0.74)}px; z-index: 5; display: none; text-align: center; font-family: ${theme.loudFont}; font-weight: 900; font-size: 58px; line-height: 1.2; color: #fff; -webkit-text-stroke: 12px #000; paint-order: stroke fill; pointer-events: none; }
      /* While the picture stands still, anything you can edit shows on hover and when selected. */
      body.still [data-edit] { cursor: pointer; }
      body.still [data-edit]:hover { outline: 4px solid rgba(255, 107, 237, 0.55); outline-offset: 8px; border-radius: 6px; }
      body.still [data-picked] { outline: 4px solid #ff6bed !important; outline-offset: 8px; border-radius: 6px; }
      body.still svg text[data-edit]:hover { fill: #ff6bed; outline: none; }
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
      const scale = () => window.innerWidth / ${theme.width};
      const fit = () => { stage.style.transform = "scale(" + scale() + ")"; };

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
            const want = Number(video.dataset.mediaStart || 0) + Math.max(0, at - scene.start) * rate;
            video.playbackRate = rate;
            if (!on || !playing) {
              video.pause();
              if (on && Math.abs(video.currentTime - want) > 0.04) video.currentTime = want;
            } else {
              if (video.paused || Math.abs(video.currentTime - want) > 0.35) video.currentTime = want;
              if (video.paused) video.play().catch(() => {});
            }
          });
        });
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
        if (data.type === "play") play();
        if (data.type === "pause") pause();
        if (data.type === "seek") {
          time = Math.min(total, Math.max(0, data.time));
          show(time);
          if (playing) sound(time);
        }
        if (data.type === "pick") {
          document.querySelectorAll("[data-picked]").forEach(el => el.removeAttribute("data-picked"));
          if (data.edit) sections[data.scene]?.querySelector('[data-edit="' + data.edit + '"]' + (data.line ? '[data-line="' + data.line + '"]' : ""))?.setAttribute("data-picked", "");
        }
      });

      // A click on the picture says which field of the script is under the pointer, and where it is.
      function report(type, event) {
        if (playing) return;
        const target = event.target.closest("[data-edit]");
        const section = event.target.closest(".scene");
        if (!section) return;
        const box = target?.getBoundingClientRect();
        tell({
          type,
          scene: Number(section.dataset.scene),
          edit: target?.dataset.edit,
          line: target?.dataset.line ? Number(target.dataset.line) : undefined,
          alt: event.altKey,
          box: box && { left: box.left, top: box.top, width: box.width, height: box.height },
          size: target ? parseFloat(getComputedStyle(target).fontSize) * scale() : 0,
        });
      }
      addEventListener("click", event => report("click", event));
      addEventListener("dblclick", event => report("dblclick", event));
      // Keys belong to the editor, also while the pointer is over the picture.
      addEventListener("keydown", (event) => {
        if ([" ", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) event.preventDefault();
        tell({ type: "key", key: event.key, code: event.code, shiftKey: event.shiftKey, metaKey: event.metaKey, ctrlKey: event.ctrlKey, altKey: event.altKey });
      });
      // For checking playback from outside: where the clock is and what each player is doing.
      window.__program = { get time() { return time; }, get playing() { return playing; }, clips, players, scenes };
      addEventListener("resize", () => { fit(); });
      fit();
      show(0);
      document.fonts.ready.then(() => tell({ type: "ready", total }));
    </script>
  </body>
</html>`;
  return { html, total, scenes, clips };
}
