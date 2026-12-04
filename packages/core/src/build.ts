import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { blocksScene } from "./scenes/blocks.ts";
import { cameraScene } from "./scenes/camera.ts";
import { canvasScene } from "./scenes/canvas.ts";
import { clipScene } from "./scenes/clip.ts";
import { codeScene } from "./scenes/code.ts";
import { cutsScene } from "./scenes/cuts.ts";
import { keywordScene } from "./scenes/keyword.ts";
import { shotScene } from "./scenes/shot.ts";
import { diagramScene, sketchScene } from "./scenes/sketch.ts";
import { statementScene } from "./scenes/statement.ts";
import { withTransition } from "./scenes/moves.ts";
import { esc } from "./scenes/shared.ts";
import { linesOf } from "./speech.ts";
import { placeSound, type Cue, type PlacedSound } from "./sound.ts";
import { boxStyle, cameraOf, splitBox } from "./camera.ts";
import { tall, theme, withHeight } from "./theme.ts";
import type { ScenePlan } from "./timeline.ts";
import { scenesOf, type Scene, type Video } from "./types.ts";
import { aspectOf } from "./voice.ts";
import { seconds } from "./facts.ts";

const ROOT = join(import.meta.dirname, "../../..");
const id = (index: number) => `scene-${String(index + 1).padStart(2, "0")}`;

/** How a scene reaches the files it shows: the address to load one from, and how long a recording is. */
export interface Assets {
  url: (path: string) => string;
  seconds: (path: string) => number;
  /** Width divided by height of a recording. */
  aspect: (path: string) => number;
}

/** The HyperFrames composition of one scene, with its transitions from and to its neighbours. */
export async function renderScene(
  scene: Scene,
  plan: ScenePlan,
  sceneId: string,
  assets: Assets,
  cue: Cue,
  /** The style of the video: a report moves some of its pictures in. */
  style?: string,
  /** How the scene after this one takes over, so this one can give way to it. */
  out?: string,
): Promise<string> {
  const file = await compose(scene, plan, sceneId, assets, cue, style);
  return withTransition(file, sceneId, plan.duration, scene.into, out);
}

function compose(
  scene: Scene,
  plan: ScenePlan,
  sceneId: string,
  assets: Assets,
  cue: Cue,
  style?: string,
): Promise<string> | string {
  switch (scene.type) {
    case "keyword":
      return keywordScene(scene, plan, sceneId);
    case "statement":
      return statementScene(scene, plan, sceneId, cue);
    case "code":
      return codeScene(scene, plan, sceneId, cue);
    case "sketch":
      return sketchScene(scene, plan, sceneId, cue);
    case "diagram":
      return diagramScene(scene, plan, sceneId, cue);
    case "shot":
      return shotScene(scene, plan, sceneId, assets.url(scene.image), cue);
    case "clip":
      return clipScene(
        scene,
        plan,
        sceneId,
        assets.url(scene.video),
        assets.seconds(scene.video),
        assets.aspect(scene.video),
        cue,
      );
    case "cuts":
      return cutsScene(scene, plan, sceneId, assets.url, cue, style === "report");
    case "blocks":
      return blocksScene(scene, plan, sceneId, assets.url, cue);
    case "canvas":
      return canvasScene(scene, plan, sceneId, assets.url, cue);
    case "camera":
      return cameraScene(scene, plan, sceneId);
  }
}

/**
 * With the camera in a Short (in its lower half, or filling it), the title moves to the top edge,
 * out of the scene's way, and the captions sit low over the camera, below the face.
 */
export const splitOverlay = () =>
  `#short-title { top: 44px !important; font-size: 44px !important; } .caption { top: ${Math.round(theme.height * 0.85)}px !important; }`;

/** Writes a HyperFrames project for the video into `out`, replacing what was there. */
export async function buildProject(
  name: string,
  video: Video,
  plans: ScenePlan[],
  dir: string,
  out: string,
  overlay?: { title: string },
): Promise<number> {
  rmSync(join(out, "compositions"), { recursive: true, force: true });
  rmSync(join(out, "assets"), { recursive: true, force: true });
  mkdirSync(join(out, "compositions"), { recursive: true });
  mkdirSync(join(out, "assets/fonts"), { recursive: true });
  mkdirSync(join(out, "assets/voice"), { recursive: true });
  mkdirSync(join(out, "assets/media"), { recursive: true });
  // A screenshot or recording is copied next to the scenes and addressed from there.
  const assets: Assets = {
    url: (path) => {
      const asset = `assets/media/${basename(path)}`;
      copyFileSync(join(dir, path), join(out, asset));
      return asset;
    },
    seconds: (path) => seconds(join(dir, path)),
    aspect: (path) => aspectOf(join(dir, path)),
  };
  copyFileSync(
    join(ROOT, "assets/fonts/Excalifont-Regular.woff2"),
    join(out, "assets/fonts/Excalifont-Regular.woff2"),
  );

  const hosts: string[] = [];
  const audio: string[] = [];
  const cameras: string[] = [];
  // A Short with the camera on puts the scene in the upper half and you in the lower one, or you
  // over the whole picture.
  const cams = scenesOf(video).map((scene, index) => cameraOf(video, scene, plans[index]!, tall()));
  const sounds: PlacedSound[] = [];
  let whooshes = 0;
  const scenes = scenesOf(video);
  for (const [index, scene] of scenes.entries()) {
    const plan = plans[index]!;
    const sceneId = id(index);
    const camera = cams[index];
    const split = camera?.split ?? false;
    const room = split ? splitBox().top : theme.height;
    writeFileSync(
      join(out, `compositions/${sceneId}.html`),
      await withHeight(room, () =>
        renderScene(
          scene,
          plan,
          sceneId,
          assets,
          (at, sound) => {
            // Never let a sound run into the next scene's first frames or past the end of this one.
            if (video.sound !== false && at < plan.duration - 0.2) {
              sounds.push(placeSound(plan.start + at, sound, sound === "whoosh" ? whooshes++ : 0));
            }
          },
          video.style,
          scenes[index + 1]?.into,
        ),
      ),
    );
    hosts.push(
      `      <div id="${sceneId}" data-composition-id="${sceneId}" data-composition-src="compositions/${sceneId}.html" data-start="${plan.start}" data-duration="${plan.duration}" data-track-index="1" data-track-kind="graphics" data-width="${theme.width}" data-height="${room}"></div>`,
    );
    if (camera) {
      mkdirSync(join(out, "assets/camera"), { recursive: true });
      camera.spans.forEach((span, n) => {
        const asset = `assets/camera/${basename(span.file)}`;
        copyFileSync(span.file, join(out, asset));
        cameras.push(
          `      <video id="camera-${index + 1}-${n + 1}" class="clip camera" src="${asset}" muted playsinline data-start="${(plan.start + span.start).toFixed(2)}" data-duration="${span.duration.toFixed(2)}" data-media-start="${span.from.toFixed(2)}" data-track-index="3" style="${boxStyle(camera.box)}"></video>`,
        );
      });
    }
    for (const [beat, clip] of plan.beats.entries()) {
      // A sentence without a voice yet leaves a silent gap of its length.
      if (!clip.file) continue;
      const asset = `assets/voice/${index + 1}-${beat + 1}.mp3`;
      copyFileSync(clip.file, join(out, asset));
      audio.push(
        `      <audio id="voice-${index + 1}-${beat + 1}" class="clip" src="${asset}" data-start="${(plan.start + clip.at).toFixed(2)}" data-duration="${clip.length.toFixed(2)}" data-track-index="2" data-volume="1"></audio>`,
      );
    }
  }

  if (sounds.length) {
    mkdirSync(join(out, "assets/sfx"), { recursive: true });
  }
  // Two sounds that overlap in time go on separate tracks, so each stays a clip of its own in the editor.
  const lanes: number[] = [];
  [...sounds]
    .sort((a, b) => a.start - b.start)
    .forEach((sound, index) => {
      copyFileSync(join(ROOT, "assets/sfx", sound.file), join(out, "assets/sfx", sound.file));
      let lane = lanes.findIndex((end) => end <= sound.start);
      if (lane < 0) lane = lanes.length;
      lanes[lane] = sound.start + sound.duration;
      audio.push(
        `      <audio id="sfx-${index + 1}" class="clip" src="assets/sfx/${sound.file}" data-start="${sound.start}" data-duration="${sound.duration}" data-track-index="${5 + lane}" data-volume="${sound.volume}"${sound.rate === 1 ? "" : ` data-playback-rate="${sound.rate}"`}></audio>`,
      );
    });

  const last = plans.at(-1)!;
  const total = Math.round((last.start + last.duration) * 100) / 100;
  // Music runs quietly under the whole video and fades at both ends.
  if (video.music && existsSync(join(dir, video.music.file))) {
    copyFileSync(
      join(dir, video.music.file),
      join(out, "assets/media", basename(video.music.file)),
    );
    audio.push(
      `      <audio id="music" class="clip" src="assets/media/${basename(video.music.file)}" data-start="0" data-duration="${total}" data-track-index="4" data-volume="${video.music.volume ?? 0.14}" data-fade-in="1.5" data-fade-out="2.5"></audio>`,
    );
  }
  // A Short carries its title on top and the spoken sentence as a caption, because most are watched without sound.
  const over: string[] = [];
  if (overlay) {
    const lines = linesOf(video);
    const ends = plans.flatMap((plan) => plan.beats.map((beat) => plan.start + beat.at));
    over.push(
      `      <div id="short-title" class="clip" data-start="0" data-duration="${total}" data-track-index="20">${esc(overlay.title)}</div>`,
    );
    if (cams.some(Boolean)) over.unshift(`      <style>${splitOverlay()}</style>`);
    // Captions are on unless the script turns them off.
    if (video.captions !== false)
      ends.forEach((start, n) => {
        // A caption stays until the next sentence starts, so the screen is never without words.
        const from = Math.max(0, start - 0.1);
        const until = n + 1 < ends.length ? ends[n + 1]! - 0.1 : total;
        over.push(
          `      <div id="caption-${n + 1}" class="clip caption" data-start="${from.toFixed(2)}" data-duration="${Math.max(0.3, until - from).toFixed(2)}" data-track-index="21">${esc(lines[n]!.say)}</div>`,
        );
      });
  }
  writeFileSync(
    join(out, "index.html"),
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${theme.width}, height=${theme.height}" />
    <title>${video.title}</title>
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { margin: 0; width: ${theme.width}px; height: ${theme.height}px; overflow: hidden; background: ${theme.ground}; }
      #ground { position: absolute; inset: 0; background: ${theme.ground}; }
      #short-title { position: absolute; left: 80px; right: 80px; top: 170px; z-index: 5; text-align: center; font-family: ${theme.loudFont}; font-weight: 900; font-size: 60px; line-height: 1.1; color: ${theme.accent}; }
      .camera { z-index: 4; }
      .caption { position: absolute; left: 90px; right: 90px; top: ${Math.round(theme.height * 0.74)}px; z-index: 5; text-align: center; font-family: ${theme.loudFont}; font-weight: 900; font-size: 58px; line-height: 1.2; color: #fff; -webkit-text-stroke: 12px #000; paint-order: stroke fill; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${total}" data-width="${theme.width}" data-height="${theme.height}">
      <div id="ground"></div>
${hosts.join("\n")}
${cameras.join("\n")}
${audio.join("\n")}
${over.join("\n")}
    </div>
    <script>
      window.__timelines["main"] = gsap.timeline({ paused: true });
    </script>
  </body>
</html>
`,
  );
  writeFileSync(
    join(out, "hyperframes.json"),
    `${JSON.stringify(
      {
        $schema: "https://hyperframes.heygen.com/schema/hyperframes.json",
        registry: "https://raw.githubusercontent.com/heygen-com/hyperframes/main/registry",
        paths: { blocks: "compositions", components: "compositions/components", assets: "assets" },
        media: { autoProxy: true },
        authoringSkill: "hyperframes",
      },
      null,
      2,
    )}\n`,
  );
  writeFileSync(join(out, "meta.json"), `${JSON.stringify({ id: name, name }, null, 2)}\n`);
  return total;
}
