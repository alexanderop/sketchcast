// The sound of a video, mixed by HyperFrames' own mixer, the one `npx hyperframes render` uses.
// The sentences share one bus with "Clean Voice" and "Even Out Levels", the music is carved to dip
// only in the voice's bands while it speaks, and a true-peak limiter keeps the mix under -1 dB.
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  analyseCarveBands,
  analyseCarveDuck,
  analyseCarveDynamics,
  carveBandsToChain,
  carveProfile,
  mixCarveSources,
} from "@hyperframes/core/audio-carve";
import {
  fxAutomationTarget,
  serializeAutomation,
  type HfAutomationLane,
} from "@hyperframes/core/audio-automation";
import {
  defaultAudioFxParams,
  mintAudioFxNodeId,
  serializeAudioFxChain,
  type HfAudioFxChain,
  type HfAudioFxNode,
} from "@hyperframes/core/audio-fx";
import { applyAudioFxPreset, getAudioFxPreset } from "@hyperframes/core/audio-fx-presets";
import { levellingResult } from "@hyperframes/core/audio-leveller";
import { processCompositionAudio, type AudioElement } from "@hyperframes/engine";
import type { Sound } from "./build.ts";

const run = promisify(execFile);

// The rate the voice and the music are measured at; the mix itself is always 48 kHz.
const RATE = 48_000;
const VOICE = "voice";
// Half strength: up to 12 dB under the voice, four bands up to 10 dB. HyperFrames' own 0.8 is tuned
// for a bed it measures at full volume; this one is measured at its quiet `volume`, so 0.8 hid it.
const CARVE = 0.5;
const EMPTY: HfAudioFxChain = { version: 1, nodes: [] };

/** Mixes the sounds `build/sound.json` lists into `file`, an AAC track of `total` seconds. */
export async function mixSound(
  build: string,
  total: number,
  file: string,
  work: string,
  signal?: AbortSignal,
): Promise<void> {
  const sounds = JSON.parse(readFileSync(join(build, "sound.json"), "utf8")) as Sound[];
  const voices = sounds.filter((sound) => sound.id.startsWith("voice-"));
  const music = sounds.find((sound) => sound.id === "music");
  // Every sentence on the video's clock, as one signal: what the bus hears and what the carve listens to.
  const speech = voices.length
    ? mixCarveSources(
        await Promise.all(
          voices.map(async (voice) => ({
            samples: await samplesOf(build, voice),
            offsetSeconds: voice.start,
          })),
        ),
        RATE,
      )
    : new Float32Array(0);
  const bus = voiceBus(speech);
  const bed = music && speech.length ? await carve(build, music, speech) : undefined;

  const elements = sounds.map((sound): AudioElement => ({
    id: sound.id,
    src: sound.src,
    start: sound.start,
    end: sound.start + sound.duration,
    mediaStart: sound.from ?? 0,
    layer: sound.track,
    volume: sound.volume,
    type: "audio",
    ...(sound.rate ? { playbackRate: sound.rate } : {}),
    ...(sound.fadeIn ? { fadeIn: sound.fadeIn } : {}),
    ...(sound.fadeOut ? { fadeOut: sound.fadeOut } : {}),
    ...(voices.includes(sound)
      ? {
          groupId: VOICE,
          groupVolume: 1,
          groupFxChain: serializeAudioFxChain(bus.chain),
          ...(bus.automation ? { groupAutomation: bus.automation } : {}),
        }
      : {}),
    ...(sound === music && bed ? bed : {}),
  }));
  const mixed = await processCompositionAudio(elements, build, work, file, total, signal, {
    // A limiter has no lookahead and lets the start of a word through; this one holds the ceiling.
    masterFxChain: serializeAudioFxChain({
      version: 1,
      nodes: [
        {
          type: "truepeak",
          id: "ceiling",
          enabled: true,
          params: { ...defaultAudioFxParams("truepeak"), ceiling: -1.5 },
        },
      ],
    }),
  });
  if (!mixed.success)
    throw new Error(`The sound could not be mixed: ${mixed.error ?? "no reason"}`);
}

/** The chain of the voice bus: Clean Voice, and a lane that evens its level over the video. */
function voiceBus(speech: Float32Array): { chain: HfAudioFxChain; automation?: string } {
  const chain = applyAudioFxPreset(EMPTY, getAudioFxPreset("voice-clean")!);
  const levelled = speech.length ? levellingResult(chain, speech, RATE) : null;
  // A bus lane is on the video's clock, and so is `speech`.
  return levelled
    ? { chain: levelled.chain, automation: serializeAutomation(levelled.automation) }
    : { chain };
}

/**
 * The carve of the music under the voice, as HyperFrames' Studio writes it: a peaking filter on each
 * band the voice uses and a gain stage, each following the voice's level, so the bed comes back up
 * between sentences.
 */
async function carve(
  build: string,
  music: Sound,
  speech: Float32Array,
): Promise<Pick<AudioElement, "fxChain" | "automation"> | undefined> {
  const profile = carveProfile(CARVE);
  // On the bed's clock, and only as long as it plays.
  const from = Math.round(music.start * RATE);
  const voice = speech.subarray(from, from + Math.round(music.duration * RATE));
  // The chain hears the bed after its volume, so the level match measures it there too.
  const bed = (await samplesOf(build, music)).map((sample) => sample * music.volume);
  const bands = analyseCarveBands(voice, RATE, profile);
  const duck = analyseCarveDuck(voice, bed, RATE, profile, 0);
  if (!bands.length && !duck.length) return undefined;

  let chain = EMPTY;
  const mint = (node: HfAudioFxNode): HfAudioFxNode => {
    const minted = { ...node, id: mintAudioFxNodeId(chain), fromCarve: true };
    chain = { version: 1, nodes: [...chain.nodes, minted] };
    return minted;
  };
  const filters = carveBandsToChain(bands).nodes.map(mint);
  const gain = duck.length
    ? mint({
        type: "gain",
        enabled: true,
        params: { ...defaultAudioFxParams("gain"), gain: 0 },
      })
    : undefined;
  const lanes = [
    ...analyseCarveDynamics(voice, RATE, bands).flatMap((dynamics, index) =>
      laneOf(filters[index]?.id, dynamics.points),
    ),
    ...laneOf(gain?.id, duck),
  ];
  return {
    fxChain: serializeAudioFxChain(chain),
    ...(lanes.length ? { automation: serializeAutomation({ version: 1, lanes }) } : {}),
  };
}

/** One envelope on a node's gain. A lane holds its first value back to the start, so it starts at no cut. */
function laneOf(id: string | undefined, points: { t: number; v: number }[]): HfAutomationLane[] {
  if (!id) return [];
  const timed = points.map((p) => ({ t: Number(p.t.toFixed(3)), v: p.v })).filter((p) => p.t >= 0);
  if ((timed[0]?.t ?? 0) > 0) timed.unshift({ t: 0, v: 0 });
  return timed.length > 1 ? [{ target: fxAutomationTarget(id, "gain"), points: timed }] : [];
}

/** The mono samples a clip plays, from its start in the file for its length. */
async function samplesOf(build: string, sound: Sound): Promise<Float32Array> {
  const { stdout } = await run(
    "ffmpeg",
    [
      "-v",
      "error",
      "-ss",
      String(sound.from ?? 0),
      "-t",
      String(sound.duration * (sound.rate ?? 1)),
      "-i",
      join(build, sound.src),
      "-vn",
      "-ac",
      "1",
      "-ar",
      String(RATE),
      "-f",
      "f32le",
      "-",
    ],
    { encoding: "buffer", maxBuffer: 1 << 30 },
  );
  // A copy, because a Buffer may start at an offset a Float32Array cannot.
  return new Float32Array(
    stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length),
  );
}
