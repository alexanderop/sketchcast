// A small electric piano and bass score, in 4/4 at 100 BPM.
// Run with Node to print the same stereo master after changing a chord or cue.
import { execFileSync } from "node:child_process";
const rate = 48000,
  seconds = 52,
  tau = Math.PI * 2;
const mix = new Float32Array(seconds * rate * 2);
function play(start, duration, pan, voice) {
  const offset = Math.round(start * rate);
  for (let n = 0; n < duration * rate && offset + n < seconds * rate; n++) {
    const t = n / rate;
    const gain = Math.min(1, t / 0.009, (duration - t) / 0.06);
    const sample = voice(t) * gain;
    mix[(offset + n) * 2] += sample * (1 - pan);
    mix[(offset + n) * 2 + 1] += sample * (1 + pan);
  }
}
function key(at, midi, vol, pan = 0, decay = 0.55) {
  const hz = 440 * 2 ** ((midi - 69) / 12);
  play(at, decay * 4, pan, (t) => {
    const a = hz * t * tau;
    return (
      vol *
      Math.exp(-t / decay) *
      (Math.sin(a + 0.36 * Math.sin(2 * a) * Math.exp(-t * 9)) +
        0.16 * Math.sin(2.005 * a) +
        0.06 * Math.sin(3 * a))
    );
  });
}
const chords = [
  [38, 57, 60, 64, 65],
  [34, 53, 57, 60, 62],
  [41, 57, 60, 64, 67],
  [36, 55, 58, 62, 64],
];
for (let bar = 0; bar < 21; bar++) {
  const at = bar * 2.4,
    [bass, ...notes] = chords[bar % 4];
  const gain = bar === 11 ? 0.36 : bar >= 12 && bar < 15 ? 0.55 : 1;
  key(at, bass, 0.28 * gain, 0, 0.61);
  if (bar < 20) key(at + 1.5, bass + 12, 0.13 * gain, 0, 0.27);
  notes.forEach((v, i) => key(at + 0.024 * i, v, 0.09 * gain, (i - 1.5) * 0.18, 0.86));
  if (bar === 20) break;
  [0, 2, 1, 3].forEach((v, i) => {
    const time = at + [0.3, 0.9, 1.2, 1.95][i];
    key(time, notes[v] + 12, 0.087 * gain, i % 2 ? 0.28 : -0.3, 0.19);
    key(time + 0.45, notes[v] + 12, 0.027 * gain, i % 2 ? -0.34 : 0.32, 0.22);
  });
  if (bar >= 3 && bar !== 11 && bar !== 12)
    for (const offset of [0, 1.2]) {
      play(
        at + offset,
        0.3,
        0,
        (t) => 0.22 * Math.exp(-16 * t) * Math.sin(tau * (49 * t + 1.9 * (1 - Math.exp(-45 * t)))),
      );
      play(
        at + offset + 0.6,
        0.1,
        0.12,
        (t) => 0.07 * Math.exp(-50 * t) * (Math.sin(tau * 802 * t) + Math.sin(tau * 1292 * t)),
      );
    }
}
for (const [at, n] of [
  [5.47, 81],
  [5.63, 84],
  [19.9, 81],
  [23.87, 84],
  [39.9, 84],
  [42.52, 49],
  [42.71, 46],
  [49.41, 69],
  [49.62, 72],
  [49.83, 76],
  [50.04, 81],
])
  key(at, n, 0.22, 0, 0.26);
execFileSync(
  "ffmpeg",
  [
    "-loglevel",
    "error",
    "-y",
    "-f",
    "f32le",
    "-ar",
    String(rate),
    "-ac",
    "2",
    "-i",
    "pipe:0",
    "-af",
    "afade=t=out:st=50.4:d=0.9",
    "-b:a",
    "192k",
    "orbit.m4a",
  ],
  { cwd: import.meta.dirname, input: Buffer.from(mix.buffer) },
);
