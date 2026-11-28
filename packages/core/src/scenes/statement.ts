import { normalize, wordStarts } from "../align.ts";
import type { Cue } from "../sound.ts";
import { theme, within } from "../theme.ts";
import type { ScenePlan } from "../timeline.ts";
import type { StatementScene } from "../types.ts";
import { esc, fit, sceneFile, t } from "./shared.ts";

// A word shorter than this ("the", "not") is said too often to tell where a line starts.
const TELLING = 4;

/**
 * The second each line is spoken at, when every line after the first opens with a word of the
 * sentence. The card and the sentence are written apart, so often they share no words: then the
 * lines share the time evenly.
 */
function lineStarts(
  lines: string[],
  say: string,
  words: ScenePlan["beats"][number]["words"],
): number[] | undefined {
  const starts = words && wordStarts(say, words);
  if (!starts) return undefined;
  const written = normalize(say);
  let from = 0;
  const found = lines.map((line, index) => {
    if (index === 0) return 0;
    const first = normalize(line)[0] ?? "";
    const at = first.length >= TELLING ? written.indexOf(first, from) : -1;
    from = at + 1;
    return at < 0 ? undefined : starts[at];
  });
  return found.every((time) => time !== undefined) ? found : undefined;
}

export function statementScene(
  scene: StatementScene,
  plan: ScenePlan,
  id: string,
  cue: Cue,
): string {
  // One line per sentence. A long sentence breaks at the space nearest its middle, so the type stays big.
  const lines = scene.text
    .toUpperCase()
    .split(/(?<=[.!?])\s+/)
    .flatMap((line) => {
      if (line.length <= 18 || !line.includes(" ")) {
        return [line];
      }
      const spaces = [...line.matchAll(/ /g)].map((match) => match.index);
      const middle = spaces.reduce((best, at) =>
        Math.abs(at - line.length / 2) < Math.abs(best - line.length / 2) ? at : best,
      );
      return [line.slice(0, middle), line.slice(middle + 1)];
    });
  const size = fit(Math.max(...lines.map((l) => l.length)), 150, within(1500), 0.64);
  const beat = plan.beats[0]!;
  const spoken = lineStarts(lines, scene.say, beat.words);
  const landAt = (i: number) => beat.at + (spoken?.[i] ?? (beat.length * i) / lines.length);
  // Every line after the first pops in, and you hear it.
  lines.slice(1).forEach((_, i) => cue(landAt(i + 1) + 0.15, "pop"));
  return sceneFile(
    id,
    plan.duration,
    `    #${id}-stage { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: ${Math.round(size * 0.25)}px; }
    #${id}-kicker { font-family: ${theme.loudFont}; font-weight: 900; font-size: 54px; letter-spacing: 0.12em; color: ${theme.accent}; }
    .${id}-line { font-family: ${theme.loudFont}; font-weight: 900; font-size: ${size}px; line-height: 1.1; color: #fff; -webkit-text-stroke: ${Math.round(size * 0.2)}px #000; paint-order: stroke fill; }`,
    `    <div id="${id}-stage" class="clip" data-start="0" data-duration="${plan.duration}" data-track-index="1">
${scene.kicker ? `      <div id="${id}-kicker" data-edit="kicker">${esc(scene.kicker.toUpperCase())}</div>\n` : ""}${lines.map((l, i) => `      <div class="${id}-line" id="${id}-l${i}" data-edit="text">${esc(l)}</div>`).join("\n")}
    </div>`,
    lines
      .map((_, i) =>
        i === 0
          ? `    tl.fromTo("#${id}-l0", { scale: 0.88 }, { scale: 1, duration: 0.4, ease: "back.out(2.4)" }, 0);`
          : `    tl.fromTo("#${id}-l${i}", { opacity: 0, scale: 0.7 }, { opacity: 1, scale: 1, duration: 0.35, ease: "back.out(2.4)" }, ${t(landAt(i))});`,
      )
      .join("\n"),
  );
}
