import { existsSync } from "node:fs";
import { join } from "node:path";
import { layoutSketch } from "./sketch/diagramLayout.ts";
import { idsOf } from "./sketch/diagrams.ts";
import { traitsOf } from "./blockKinds.ts";
import { isTargetSeconds, LIMITS } from "./limits.ts";
import {
  scenesOf,
  type CanvasItem,
  type CanvasScene,
  type Graphic,
  type Move,
  type Video,
} from "./types.ts";

export { LIMITS };

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

// A colour of a canvas item is a name of the palette or one of its own as "#rrggbb".
const badColor = (color: string | undefined) =>
  color !== undefined && color.startsWith("#") && !/^#[0-9a-fA-F]{6}$/.test(color);
const colorAdvice = (color: string) =>
  `"${color}" is not a colour. Use a name of the palette ("ink", "accent", "quiet", "good", "bad", "blue", "yellow") or six hex digits, like "#7dd3fc".`;

/** What is wrong with a move whatever it is on: its entrance, its place and its delay. */
const SWAPS = new Set(["dissolve", "push", "morph", "shift"]);

function moveProblems(move: Move): string[] {
  const problems: string[] = [];
  const transition = move.do === "enter" || move.do === "leave" || move.do === "swap";
  if (move.how !== undefined && !transition) {
    problems.push(
      `"how" names the transition of an enter, a leave or a swap, and the move on "${move.on}" is a ${move.do}.`,
    );
  } else if (move.do === "swap" && move.how !== undefined && !SWAPS.has(move.how)) {
    problems.push(
      `a swap is a "dissolve", a "push", a "morph" or a "shift", and the one on "${move.on}" is a "${move.how}".`,
    );
  } else if (
    move.do !== "swap" &&
    (move.how === "push" || move.how === "morph" || move.how === "shift")
  ) {
    problems.push(
      `"${move.how}" takes two things, so it belongs to a "swap". Give the ${move.do} on "${move.on}" another "how".`,
    );
  }
  if (move.do === "swap" && (!move.with || move.with === move.on)) {
    problems.push(`a swap on "${move.on}" needs "with": the other item, which takes its place.`);
  }
  if (move.with !== undefined && move.do !== "swap") {
    problems.push(`"with" belongs to a "swap", and the move on "${move.on}" is a ${move.do}.`);
  }
  if ((move.for !== undefined || move.ease !== undefined) && !transition && move.do !== "move") {
    problems.push(
      `"for" and "ease" shape an enter, a leave, a swap or a move, and the move on "${move.on}" is a ${move.do}.`,
    );
  }
  const [shortest, longest] = LIMITS.moveFor;
  if (move.for !== undefined && !(move.for >= shortest! && move.for <= longest!)) {
    problems.push(
      `"for" on "${move.on}" is ${move.for}. A transition takes ${shortest} to ${longest} seconds.`,
    );
  }
  if (move.do === "move" && !Object.keys(move.place ?? {}).length) {
    problems.push(
      `a move on "${move.on}" needs a "place" with at least one of "x", "y", "w", "h", "scale", "turn", "opacity" and "color".`,
    );
  }
  if (move.place !== undefined && move.do !== "move") {
    problems.push(`"place" belongs to a "move", and the move on "${move.on}" is a ${move.do}.`);
  }
  const place = move.place ?? {};
  if (
    (place.scale !== undefined && !(place.scale > 0 && place.scale <= 4)) ||
    (place.opacity !== undefined && (place.opacity < 0 || place.opacity > 1)) ||
    [place.x, place.y, place.w, place.h].some(
      (share) => share !== undefined && Math.abs(share) > 1.2,
    )
  ) {
    problems.push(
      `the place of "${move.on}" is out of range: "x", "y", "w" and "h" are shares of the picture, "scale" goes up to 4 and "opacity" from 0 to 1.`,
    );
  }
  if (move.after !== undefined && !(move.after >= 0 && move.after <= LIMITS.moveAfter)) {
    problems.push(
      `"after" on "${move.on}" is ${move.after}. It is seconds into the sentence, from 0 to ${LIMITS.moveAfter}.`,
    );
  }
  return problems;
}

/** Whether an item reaches past the edge of the picture. A text is as wide as its words. */
function leavesPicture(item: CanvasItem): boolean {
  const [x0, x1] = [Math.min(item.x, item.x + item.w), Math.max(item.x, item.x + item.w)];
  const [y0, y1] = [Math.min(item.y, item.y + item.h), Math.max(item.y, item.y + item.h)];
  const right = item.is === "text" || item.is === "code" ? x0 : x1;
  return x0 < -0.02 || y0 < -0.02 || right > 1.02 || y1 > 1.02;
}

function sizeless(item: CanvasItem): boolean {
  return item.is === "line" || item.is === "arrow"
    ? Math.hypot(item.w, item.h) < 0.01
    : !(item.w > 0) || !(item.h > 0);
}

/**
 * What is wrong with an item of a canvas once its moves have taken it somewhere: it still stays
 * inside the picture and keeps a size, and only what has a colour takes another one.
 */
function movedItemProblems(scene: CanvasScene): string[] {
  const now = new Map(scene.items.map((item) => [item.id, item]));
  const problems: string[] = [];
  scene.steps.forEach((step, n) => {
    const moves = (step.moves ?? [])
      .filter((move) => move.do === "move" && move.place)
      .toSorted((a, b) => (a.after ?? 0) - (b.after ?? 0));
    for (const move of moves) {
      const item = now.get(move.on);
      if (item === undefined) continue;
      const { x, y, w, h, color } = move.place!;
      const name = `the ${item.is} "${item.id}"`;
      if (color !== undefined && (item.is === "code" || item.is === "image")) {
        problems.push(
          `step ${n + 1} gives ${name} the colour "${color}", and a ${item.is} has none. Take "color" out of its place.`,
        );
      } else if (badColor(color)) {
        problems.push(`step ${n + 1} moves ${name} to ${colorAdvice(color!)}`);
      }
      if (x === undefined && y === undefined && w === undefined && h === undefined) continue;
      const moved = { ...item, x: x ?? item.x, y: y ?? item.y, w: w ?? item.w, h: h ?? item.h };
      now.set(move.on, moved);
      if (leavesPicture(moved)) {
        problems.push(
          `step ${n + 1} moves ${name} out of the picture. Its "x", "y", "w" and "h" stay shares from 0 to 1.`,
        );
      } else if (sizeless(moved)) {
        problems.push(
          `step ${n + 1} leaves ${name} with no size. Give it a "w" and an "h" above 0.`,
        );
      }
    }
  });
  return problems;
}

/**
 * What is wrong with the moves of one sentence taken together: a thing may go to a few places
 * while it is spoken, each at a moment of its own.
 */
function sentenceProblems(moves: ReadonlyArray<Move>, sentence: number): string[] {
  const afters = new Map<string, number[]>();
  for (const move of moves)
    if (move.do === "move") afters.set(move.on, [...(afters.get(move.on) ?? []), move.after ?? 0]);
  return [...afters].flatMap(([on, times]) => [
    ...(times.length > LIMITS.movesPerSentence
      ? [
          `step ${sentence + 1} moves "${on}" ${times.length} times. One sentence takes at most ${LIMITS.movesPerSentence} moves of one thing; give the rest to the next sentence.`,
        ]
      : []),
    ...(new Set(times).size < times.length
      ? [
          `step ${sentence + 1} moves "${on}" twice at the same moment. Give each move of it in one sentence its own "after", or join their places into one.`,
        ]
      : []),
  ]);
}

/**
 * What leaves before it has come in: a leave, or a swap that gives it away, in an earlier
 * sentence than its enter, its pop or the swap that brings it in, or earlier in the same one.
 */
function orderProblems(steps: ReadonlyArray<{ readonly moves?: ReadonlyArray<Move> }>): string[] {
  const moment = (step: number, move: Move) => step * 1000 + (move.after ?? 0);
  const ins = new Map<string, number>();
  const outs = new Map<string, { at: number; step: number }>();
  steps.forEach((step, n) => {
    for (const move of step.moves ?? []) {
      const at = moment(n, move);
      const comes =
        move.do === "enter" || move.do === "pop"
          ? move.on
          : move.do === "swap"
            ? move.with
            : undefined;
      if (comes !== undefined && !ins.has(comes)) ins.set(comes, at);
      if ((move.do === "leave" || move.do === "swap") && !outs.has(move.on))
        outs.set(move.on, { at, step: n });
    }
  });
  return [...outs].flatMap(([on, out]) => {
    const enters = ins.get(on);
    return enters !== undefined && out.at < enters
      ? [
          `"${on}" leaves in step ${out.step + 1} before it comes in, in step ${Math.floor(enters / 1000) + 1}. Let it leave after its entrance.`,
        ]
      : [];
  });
}

/** What is wrong with a drawn picture, in the limits that keep it readable. */
function graphicProblems(graphic: Graphic, dir?: string): string[] {
  const problems: string[] = [];
  if (graphic.kind === "grid") {
    const from = graphic.from ?? 1;
    if (graphic.count < 4 || graphic.count > LIMITS.gridCells) {
      problems.push(`the grid has ${graphic.count} cells. Use 4 to ${LIMITS.gridCells}.`);
    }
    if (!graphic.lit.length || graphic.lit.some((n) => n < from || n >= from + graphic.count)) {
      problems.push(
        `"lit" names the cells that light up, from ${from} to ${from + graphic.count - 1}.`,
      );
    }
    if (graphic.label !== undefined && words(graphic.label) > LIMITS.itemWords) {
      problems.push(
        `the grid's label has ${words(graphic.label)} words. Use at most ${LIMITS.itemWords}.`,
      );
    }
  }
  if (graphic.kind === "line") {
    if (!(graphic.to > graphic.from)) problems.push(`the line runs from "from" up to "to".`);
    if (graphic.points.length < 1 || graphic.points.length > LIMITS.linePoints) {
      problems.push(`the line has ${graphic.points.length} points. Use 1 to ${LIMITS.linePoints}.`);
    }
    const inside = (n: number) => n >= graphic.from && n <= graphic.to;
    if (
      graphic.points.some((point) => !inside(point.at) || !point.label.trim()) ||
      (graphic.band && (!inside(graphic.band.from) || !inside(graphic.band.to)))
    ) {
      problems.push(
        `every point and the band lie between ${graphic.from} and ${graphic.to}, and a point has a label.`,
      );
    }
    if (graphic.points.some((point) => words(point.label) > LIMITS.labelWords)) {
      problems.push(`a point's label has at most ${LIMITS.labelWords} words.`);
    }
  }
  if (
    graphic.kind === "compare" &&
    (graphic.bars.length < 2 ||
      graphic.bars.length > LIMITS.compareBars ||
      graphic.bars.some((bar) => !(bar.value > 0) || !bar.label.trim() || !bar.text.trim()))
  ) {
    problems.push(
      `a comparison holds 2 to ${LIMITS.compareBars} bars, each with a label, a value above 0 and the text on it.`,
    );
  }
  if (graphic.kind === "count" && (!(graphic.to > 0) || !graphic.unit.trim())) {
    problems.push(`a count needs a number above 0 in "to" and a "unit".`);
  }
  if (graphic.kind === "logos") {
    if (!graphic.logos.length || graphic.logos.length > LIMITS.logos) {
      problems.push(`${graphic.logos.length} logos. Show 1 to ${LIMITS.logos}.`);
    }
    for (const logo of graphic.logos) {
      if (!logo || (dir && !existsSync(join(dir, logo))))
        problems.push(`there is no file ${logo}.`);
    }
    if (graphic.joiner !== undefined && graphic.logos.length !== 2) {
      problems.push(`a "joiner" stands between exactly two logos.`);
    }
    if (graphic.label !== undefined && words(graphic.label) > LIMITS.itemWords) {
      problems.push(
        `the label has ${words(graphic.label)} words. Use at most ${LIMITS.itemWords}.`,
      );
    }
  }
  if (graphic.kind === "quote") {
    if (!graphic.text.trim() || words(graphic.text) > LIMITS.quoteWords) {
      problems.push(`the quote has ${words(graphic.text)} words. Quote 1 to ${LIMITS.quoteWords}.`);
    }
    if (graphic.mark !== undefined && !graphic.text.includes(graphic.mark)) {
      problems.push(`"mark" is not part of the quote. Copy the words from "text" exactly.`);
    }
    if (!graphic.by.trim() || words(graphic.by) > LIMITS.itemWords) {
      problems.push(`"by" names who said it, in at most ${LIMITS.itemWords} words.`);
    }
  }
  return problems;
}

/** Problems with a script. An empty list means it can be built. With `dir`, files the script names are checked too. */
export function checkVideo(video: Video, dir?: string, allowEmpty = false): string[] {
  const problems: string[] = [];
  if (!video.parts?.length || (!allowEmpty && !scenesOf(video).length)) {
    problems.push(
      "The video has no scenes. A script is a list of parts, and each part is a list of scenes.",
    );
    return problems;
  }
  for (const part of video.parts) {
    if (!part.name?.trim()) {
      problems.push('A part has no name. Name it after its job, like "The problem".');
    }
    if (part.scenes.length > LIMITS.partScenes) {
      problems.push(
        `Part "${part.name}" has ${part.scenes.length} scenes. You record a part in one take, so keep it to ${LIMITS.partScenes}.`,
      );
    }
  }
  if (video.speed !== undefined && !(video.speed >= 0.8 && video.speed <= 1.5)) {
    problems.push(
      `"speed" is ${video.speed}. The AI voice can speak from 0.8 to 1.5 times as fast.`,
    );
  }
  if (video.targetSeconds !== undefined && !isTargetSeconds(video.targetSeconds)) {
    problems.push(
      `"targetSeconds" is ${JSON.stringify(video.targetSeconds)}. A target length is a number of seconds, 1 or more, like 90.`,
    );
  }
  if (video.thumbnail) {
    if (!video.thumbnail.text?.trim() || words(video.thumbnail.text) > LIMITS.thumbnailWords) {
      problems.push(
        `The thumbnail text has ${words(video.thumbnail.text ?? "")} words. A thumbnail is read in a second: use 1 to ${LIMITS.thumbnailWords}.`,
      );
    }
    if ((video.thumbnail.kicker?.length ?? 0) > LIMITS.kickerChars) {
      problems.push(`The thumbnail's small line is longer than ${LIMITS.kickerChars} characters.`);
    }
    if (video.thumbnail.image && dir && !existsSync(join(dir, video.thumbnail.image))) {
      problems.push(`The thumbnail names ${video.thumbnail.image}, which does not exist.`);
    }
  }
  const cameraPlace = (camera: unknown, at: string) => {
    if (typeof camera !== "object" || camera === null) return;
    for (const key of ["x", "y"] as const) {
      const value = (camera as Record<string, unknown>)[key];
      if (value !== undefined && !(typeof value === "number" && value >= 0 && value <= 1)) {
        problems.push(
          `${at}: the camera's "${key}" is ${String(value)}. It is the middle of the bubble, as a share of the picture from 0 to 1.`,
        );
      }
    }
  };
  cameraPlace(video.camera, "The video");
  scenesOf(video).forEach((scene, i) => {
    const at = `Scene ${i + 1} (${scene.type})`;
    cameraPlace(scene.camera, at);
    const spoken =
      scene.type === "sketch" ||
      scene.type === "diagram" ||
      scene.type === "blocks" ||
      scene.type === "canvas"
        ? scene.steps
        : [scene];
    for (const item of spoken) {
      if (!item.say.trim()) {
        problems.push(`${at}: a "say" is empty. Every scene and step needs one sentence.`);
      } else if (words(item.say) > LIMITS.sayWords) {
        problems.push(
          `${at}: "${item.say.slice(0, 40)}…" has ${words(item.say)} words. Keep a "say" to ${LIMITS.sayWords} words or split the scene.`,
        );
      }
    }
    if (scene.type === "keyword" && scene.text.length > LIMITS.keywordChars) {
      problems.push(
        `${at}: "${scene.text}" is ${scene.text.length} characters. A keyword is one identifier, at most ${LIMITS.keywordChars}.`,
      );
    }
    if (scene.type === "statement" && words(scene.text) > LIMITS.statementWords) {
      problems.push(
        `${at}: the statement has ${words(scene.text)} words. Use at most ${LIMITS.statementWords}.`,
      );
    }
    if (
      (scene.type === "keyword" || scene.type === "statement") &&
      (scene.kicker?.length ?? 0) > LIMITS.kickerChars
    ) {
      problems.push(
        `${at}: the kicker is ${scene.kicker!.length} characters. Keep it to ${LIMITS.kickerChars}, like "TIP 3".`,
      );
    }
    if (scene.type === "code") {
      const lines = scene.code.split("\n");
      if (lines.length > LIMITS.codeLines) {
        problems.push(
          `${at}: ${lines.length} lines of code. Show at most ${LIMITS.codeLines}; cut it down or split it over two scenes.`,
        );
      }
      const longest = Math.max(...lines.map((l) => l.length));
      if (longest > LIMITS.codeColumns) {
        problems.push(
          `${at}: a code line is ${longest} characters wide. Keep lines to ${LIMITS.codeColumns}.`,
        );
      }
      for (const n of scene.focus ?? []) {
        if (n < 1 || n > lines.length) {
          problems.push(
            `${at}: focus line ${n} does not exist. The code has ${lines.length} lines.`,
          );
        }
      }
    }
    if (scene.type === "shot") {
      if (!scene.image || (dir && !existsSync(join(dir, scene.image)))) {
        problems.push(
          `${at}: there is no file ${scene.image || "yet"}. Capture the page at 1600 x 900 and save it there.`,
        );
      }
      if (scene.label && words(scene.label) > LIMITS.labelWords) {
        problems.push(
          `${at}: the label has ${words(scene.label)} words. Use at most ${LIMITS.labelWords}.`,
        );
      }
      const { x = 0, y = 0, w = 1, h = 1 } = scene.focus ?? {};
      if (x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > 1 || y + h > 1) {
        problems.push(
          `${at}: the focus region leaves the image. x, y, w and h are shares from 0 to 1.`,
        );
      }
    }
    if (scene.type === "clip") {
      if (!scene.video || (dir && !existsSync(join(dir, scene.video)))) {
        problems.push(
          `${at}: there is no file ${scene.video}. Record it with \`agent-browser record start\` and save it there.`,
        );
      }
      if (scene.label && words(scene.label) > LIMITS.labelWords) {
        problems.push(
          `${at}: the label has ${words(scene.label)} words. Use at most ${LIMITS.labelWords}.`,
        );
      }
    }
    if (scene.type === "cuts") {
      if (!scene.cuts.length || scene.cuts.length > LIMITS.cuts) {
        problems.push(
          `${at}: ${scene.cuts.length} pictures. One sentence carries 1 to ${LIMITS.cuts}; more than that is two scenes.`,
        );
      }
      let reached = -1;
      scene.cuts.forEach((cut, n) => {
        const picture = `${at}, picture ${n + 1}`;
        const file = cut.image ?? cut.video;
        const sources = [cut.image, cut.video, cut.graphic].filter(
          (source) => source !== undefined,
        );
        if (sources.length !== 1 || (cut.graphic === undefined && !file)) {
          problems.push(
            `${picture}: give it one thing to show: a file in "image" or "video", or a "graphic".`,
          );
        } else if (cut.graphic !== undefined) {
          problems.push(
            ...graphicProblems(cut.graphic, dir).map((problem) => `${picture}: ${problem}`),
          );
          if (cut.zoom !== undefined || cut.marks !== undefined || cut.tilt !== undefined) {
            problems.push(
              `${picture}: "zoom", "marks" and "tilt" work on an image, not a graphic.`,
            );
          }
        } else if (file && dir && !existsSync(join(dir, file))) {
          problems.push(`${picture}: there is no file ${file}.`);
        }
        if (cut.cutout && dir && !existsSync(join(dir, cut.cutout))) {
          problems.push(`${picture}: there is no file ${cut.cutout}.`);
        }
        for (const [name, text] of [
          ["caption", cut.caption],
          ["tag", cut.tag],
        ] as const) {
          if (text !== undefined && (!text.trim() || words(text) > LIMITS.labelWords)) {
            problems.push(
              `${picture}: the ${name} has ${words(text)} words. Use 1 to ${LIMITS.labelWords}.`,
            );
          }
        }
        if (
          cut.header !== undefined &&
          (!cut.header.trim() || words(cut.header) > LIMITS.labelWords)
        ) {
          problems.push(
            `${picture}: the header has ${words(cut.header)} words. Use 1 to ${LIMITS.labelWords}.`,
          );
        }
        if ((cut.notes?.length ?? 0) > LIMITS.notes) {
          problems.push(
            `${picture}: ${cut.notes!.length} notes. Draw at most ${LIMITS.notes} on one picture.`,
          );
        }
        for (const note of cut.notes ?? []) {
          const spots =
            note.note === "arrow"
              ? [note.from, note.to]
              : note.note === "box"
                ? [note, { x: note.x + note.w, y: note.y + note.h }]
                : [note];
          if (spots.some(({ x, y }) => x < 0 || y < 0 || x > 1 || y > 1)) {
            problems.push(
              `${picture}: a ${note.note} leaves the picture. Its places are shares from 0 to 1.`,
            );
          }
          const text = note.note === "sticker" || note.note === "arrow" ? note.text : undefined;
          if (note.note === "sticker" && !note.text.trim()) {
            problems.push(`${picture}: a sticker needs its words in "text".`);
          }
          if (text !== undefined && words(text) > LIMITS.labelWords) {
            problems.push(
              `${picture}: the words of a ${note.note} have at most ${LIMITS.labelWords} words.`,
            );
          }
        }
        if ((cut.marks?.length ?? 0) > LIMITS.marks) {
          problems.push(`${picture}: ${cut.marks!.length} marks. Mark at most ${LIMITS.marks}.`);
        }
        if (cut.video !== undefined && cut.zoom !== undefined) {
          problems.push(`${picture}: "zoom" works on an image, and this is a recording.`);
        }
        if (cut.video !== undefined && cut.tilt !== undefined) {
          problems.push(`${picture}: "tilt" works on an image, and this is a recording.`);
        }
        for (const { x, y, w, h } of [...(cut.zoom ? [cut.zoom] : []), ...(cut.marks ?? [])]) {
          if (x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > 1 || y + h > 1) {
            problems.push(
              `${picture}: a region leaves the picture. x, y, w and h are shares from 0 to 1.`,
            );
          }
        }
        if (cut.on !== undefined) {
          const found = scene.say.toLowerCase().indexOf(cut.on.toLowerCase());
          if (n === 0) {
            problems.push(`${picture}: the first picture is there from the start. Remove "on".`);
          } else if (!cut.on.trim() || found < 0) {
            problems.push(`${picture}: "on" is "${cut.on}", which the sentence does not say.`);
          } else if (found <= reached) {
            problems.push(
              `${picture}: "${cut.on}" is spoken before the picture ahead of it comes in. Keep the pictures in the order of the sentence.`,
            );
          } else {
            reached = found;
          }
        }
      });
    }
    if (scene.type === "blocks") {
      const ids = new Set(scene.blocks.map((block) => block.id));
      if (!scene.blocks.length || scene.blocks.length > LIMITS.blocks) {
        problems.push(
          `${at}: ${scene.blocks.length} blocks. A scene holds 1 to ${LIMITS.blocks}; more than that is two scenes.`,
        );
      }
      if (ids.size !== scene.blocks.length) {
        problems.push(`${at}: two blocks share an id.`);
      }
      if (!scene.steps.length || scene.steps.length > LIMITS.blockSteps) {
        problems.push(`${at}: ${scene.steps.length} steps. Use 1 to ${LIMITS.blockSteps}.`);
      }
      const kindOf = new Map(scene.blocks.map((block) => [block.id, block.block]));
      const codeOf = new Map(
        scene.blocks.flatMap((block) =>
          block.block === "code" ? [[block.id, [block.code]] as [string, string[]]] : [],
        ),
      );
      scene.steps.forEach((step, n) =>
        problems.push(
          ...sentenceProblems(step.moves ?? [], n).map((problem) => `${at}: ${problem}`),
        ),
      );
      problems.push(...orderProblems(scene.steps).map((problem) => `${at}: ${problem}`));
      for (const move of scene.steps.flatMap((step) => step.moves ?? [])) {
        problems.push(...moveProblems(move).map((problem) => `${at}: ${problem}`));
        if (move.how === "draw") {
          problems.push(
            `${at}: only a shape of a canvas is drawn in. Give "${move.on}" another "how".`,
          );
        }
        if (move.do === "swap") {
          problems.push(
            `${at}: a swap needs two things in one place, so it belongs to a canvas. Here, let "${move.on}" leave and the other enter.`,
          );
        }
        const { w, h, color } = move.place ?? {};
        if (w !== undefined || h !== undefined || color !== undefined) {
          problems.push(
            `${at}: a block keeps the size and the colour its layout gives it, so "w", "h" and "color" in the place of "${move.on}" belong to an item of a canvas. Use "scale".`,
          );
        }
        if (!ids.has(move.on)) {
          problems.push(`${at}: a move is on "${move.on}", which is not a block in this scene.`);
        } else if (move.do === "morph" && !codeOf.has(move.on)) {
          problems.push(`${at}: "morph" only works on a code block, and "${move.on}" is not one.`);
        } else if (move.do === "highlight" && !traitsOf(kindOf.get(move.on))?.highlighted) {
          problems.push(
            `${at}: "highlight" works on a code block or a file tree, and "${move.on}" is neither.`,
          );
        } else if (move.do === "highlight" && !move.lines?.length) {
          problems.push(`${at}: a highlight on "${move.on}" needs "lines", counted from 1.`);
        } else if (move.do === "reveal" && !traitsOf(kindOf.get(move.on))?.revealed) {
          problems.push(
            `${at}: "reveal" works on a list, a terminal or a chart, and "${move.on}" is none of them.`,
          );
        } else if (move.do === "morph") {
          if (!move.to) problems.push(`${at}: a morph on "${move.on}" needs the new code in "to".`);
          else codeOf.get(move.on)!.push(move.to);
        }
      }
      for (const [id, versions] of codeOf) {
        for (const code of versions) {
          const lines = code.split("\n");
          if (lines.length > LIMITS.codeLines)
            problems.push(
              `${at}: the code in "${id}" has ${lines.length} lines. Show at most ${LIMITS.codeLines}.`,
            );
          const widest = Math.max(...lines.map((l) => l.length));
          const room =
            scene.layout === "split" ? Math.floor(LIMITS.codeColumns * 0.62) : LIMITS.codeColumns;
          if (widest > room)
            problems.push(
              `${at}: a line in "${id}" is ${widest} characters wide. In this layout keep lines to ${room}.`,
            );
        }
      }
      for (const block of scene.blocks) {
        if (block.block === "text" && words(block.text) > LIMITS.statementWords)
          problems.push(
            `${at}: the text "${block.id}" has ${words(block.text)} words. Use at most ${LIMITS.statementWords}.`,
          );
        if (block.block === "verdict" && words(block.text) > LIMITS.itemWords)
          problems.push(
            `${at}: the verdict "${block.id}" has ${words(block.text)} words. Use at most ${LIMITS.itemWords}.`,
          );
        if (
          block.block === "image" &&
          (!block.image || (dir && !existsSync(join(dir, block.image))))
        )
          problems.push(`${at}: there is no file ${block.image}.`);
        if (
          block.block === "terminal" &&
          (!block.lines.length ||
            block.lines.length > LIMITS.terminalLines ||
            block.lines.some((line) => line.length > LIMITS.codeColumns))
        ) {
          problems.push(
            `${at}: the terminal "${block.id}" holds 1 to ${LIMITS.terminalLines} lines of at most ${LIMITS.codeColumns} characters.`,
          );
        }
        if (
          block.block === "tree" &&
          (!block.lines.length || block.lines.length > LIMITS.treeLines)
        ) {
          problems.push(
            `${at}: the file tree "${block.id}" holds 1 to ${LIMITS.treeLines} lines. Show only the files the sentence is about.`,
          );
        }
        if (
          block.block === "chart" &&
          (block.bars.length < 2 ||
            block.bars.length > LIMITS.bars ||
            block.bars.some((bar) => !(bar.value > 0) || !bar.label.trim()))
        ) {
          problems.push(
            `${at}: the chart "${block.id}" holds 2 to ${LIMITS.bars} bars, each with a label and a value above 0.`,
          );
        }
        if (
          block.block === "list" &&
          (block.items.length > LIMITS.listItems ||
            block.items.some((item) => words(item) > LIMITS.itemWords))
        ) {
          problems.push(
            `${at}: the list "${block.id}" holds at most ${LIMITS.listItems} items of ${LIMITS.itemWords} words.`,
          );
        }
      }
    }
    if (scene.type === "blocks") {
      for (const block of scene.blocks) {
        if (block.nudge && (Math.abs(block.nudge.x) > 1 || Math.abs(block.nudge.y) > 1)) {
          problems.push(
            `${at}: the nudge of "${block.id}" pushes it out of the picture. "x" and "y" are shares from -1 to 1.`,
          );
        }
      }
    }
    if (scene.type === "canvas") {
      const ids = new Set(scene.items.map((item) => item.id));
      if (!scene.items.length || scene.items.length > LIMITS.canvasItems) {
        problems.push(
          `${at}: ${scene.items.length} items. A canvas holds 1 to ${LIMITS.canvasItems}; more than that is two scenes.`,
        );
      }
      if (ids.size !== scene.items.length) problems.push(`${at}: two items share an id.`);
      if (!scene.steps.length || scene.steps.length > LIMITS.blockSteps) {
        problems.push(`${at}: ${scene.steps.length} steps. Use 1 to ${LIMITS.blockSteps}.`);
      }
      const drawn = new Set(["rect", "ellipse", "line", "arrow", "pen"]);
      for (const item of scene.items) {
        const name = `the ${item.is} "${item.id}"`;
        if (!/^[A-Za-z0-9_-]+$/.test(item.id)) {
          problems.push(`${at}: the id "${item.id}" may hold letters, digits, "-" and "_" only.`);
        }
        if (leavesPicture(item)) {
          problems.push(
            `${at}: ${name} leaves the picture. "x", "y", "w" and "h" are shares from 0 to 1.`,
          );
        }
        if (sizeless(item)) {
          problems.push(`${at}: ${name} has no size. Give it a "w" and an "h" above 0.`);
        }
        if (item.is === "text" && !item.text?.trim()) {
          problems.push(`${at}: ${name} has no "text".`);
        }
        if (
          (item.is === "text" || item.is === "rect" || item.is === "ellipse") &&
          words(item.text ?? "") > LIMITS.statementWords
        ) {
          problems.push(
            `${at}: ${name} has ${words(item.text ?? "")} words. Use at most ${LIMITS.statementWords}.`,
          );
        }
        if (item.is === "code") {
          const lines = (item.text ?? "").split("\n");
          if (
            !item.text?.trim() ||
            lines.length > LIMITS.codeLines ||
            lines.some((each) => each.length > LIMITS.codeColumns)
          ) {
            problems.push(
              `${at}: ${name} holds 1 to ${LIMITS.codeLines} lines of code in "text", each at most ${LIMITS.codeColumns} characters.`,
            );
          }
        }
        if (item.is === "image" && (!item.image || (dir && !existsSync(join(dir, item.image))))) {
          problems.push(`${at}: there is no file ${item.image ?? ""} for ${name}.`);
        }
        if (item.is === "pen") {
          const points = item.points ?? [];
          if (
            points.length < 4 ||
            points.length % 2 !== 0 ||
            points.length > LIMITS.penPoints * 2 ||
            points.some((share) => share < 0 || share > 1)
          ) {
            problems.push(
              `${at}: ${name} needs "points": 2 to ${LIMITS.penPoints} pairs of x and y, as shares of its box from 0 to 1.`,
            );
          }
        }
        if (item.stroke !== undefined && !drawn.has(item.is)) {
          problems.push(
            `${at}: only a shape is drawn with a pen line, so "stroke" does nothing to ${name}. Take it out.`,
          );
        }
        if (item.dash !== undefined && !drawn.has(item.is)) {
          problems.push(
            `${at}: only a shape is drawn with a pen line, so "dash" does nothing to ${name}. Take it out.`,
          );
        }
        if (
          item.textSize !== undefined &&
          !((item.is === "rect" || item.is === "ellipse") && item.text?.trim())
        ) {
          problems.push(
            `${at}: "textSize" sizes the words inside a rect or an ellipse, and ${name} has none. A text is as large as its "h".`,
          );
        }
        if (badColor(item.color)) problems.push(`${at}: ${name} has ${colorAdvice(item.color!)}`);
        if (item.corner !== undefined && item.is !== "rect") {
          problems.push(
            `${at}: only a rect has corners to round, so "corner" does nothing to ${name}. Take it out.`,
          );
        }
        const fills = item.is === "rect" || item.is === "ellipse" || item.is === "pen";
        if (item.fill !== undefined && item.fill !== false && !fills) {
          problems.push(
            `${at}: only a rect, an ellipse or a pen can be filled, so "fill" does nothing to ${name}. Take it out.`,
          );
        }
        if (item.fill === true && item.is === "pen") {
          problems.push(
            `${at}: a pen fills flat, so "fill" on ${name} is "solid". Pen lines fill a rect or an ellipse.`,
          );
        }
        if (item.rough !== undefined && !drawn.has(item.is)) {
          problems.push(
            `${at}: only a shape is drawn with a pen, so "rough" does nothing to ${name}. Take it out.`,
          );
        }
        if (
          item.font !== undefined &&
          !(
            item.is === "text" ||
            ((item.is === "rect" || item.is === "ellipse") && item.text?.trim())
          )
        ) {
          problems.push(
            `${at}: "font" is the font of a text or of the words inside a rect or an ellipse, and ${name} has none.`,
          );
        }
        for (const key of ["weight", "align"] as const) {
          if (item[key] !== undefined && item.is !== "text") {
            problems.push(
              `${at}: "${key}" belongs to a text, so it does nothing to ${name}. Take it out.`,
            );
          }
        }
        if (item.mask !== undefined && item.is !== "image") {
          problems.push(
            `${at}: "mask" cuts a picture to a shape, and ${name} is not an image. Take it out.`,
          );
        }
        const [faint, full] = LIMITS.canvasOpacity;
        if (item.opacity !== undefined && !(item.opacity >= faint! && item.opacity <= full!)) {
          problems.push(
            `${at}: ${name} has an opacity of ${item.opacity}. Use ${faint} to ${full}; to hide it, let it leave.`,
          );
        }
      }
      const kindOf = new Map(scene.items.map((item) => [item.id, item.is]));
      problems.push(...movedItemProblems(scene).map((problem) => `${at}: ${problem}`));
      scene.steps.forEach((step, n) =>
        problems.push(
          ...sentenceProblems(step.moves ?? [], n).map((problem) => `${at}: ${problem}`),
        ),
      );
      problems.push(...orderProblems(scene.steps).map((problem) => `${at}: ${problem}`));
      for (const move of scene.steps.flatMap((step) => step.moves ?? [])) {
        problems.push(...moveProblems(move).map((problem) => `${at}: ${problem}`));
        const kind = kindOf.get(move.on);
        if (kind === undefined) {
          problems.push(`${at}: a move is on "${move.on}", which is not an item of this canvas.`);
        } else if (["highlight", "morph", "reveal"].includes(move.do)) {
          problems.push(
            `${at}: "${move.do}" is a move of a blocks scene. An item of a canvas takes enter, pop, dim, bright, leave, move and swap.`,
          );
        } else if (move.do === "swap" && move.with !== undefined && !ids.has(move.with)) {
          problems.push(
            `${at}: "${move.on}" is swapped with "${move.with}", which is not an item of this canvas.`,
          );
        } else if (
          move.how === "shift" &&
          move.with !== undefined &&
          !((kind === "text" || kind === "code") && kindOf.get(move.with) === kind)
        ) {
          problems.push(
            `${at}: a "shift" turns words into words, so "${move.on}" and "${move.with}" are two texts or two pieces of code, and they are a ${kind} and a ${kindOf.get(move.with)}. Use "morph" or "dissolve" for them.`,
          );
        } else if (move.how === "draw" && !drawn.has(kind)) {
          problems.push(`${at}: only a shape is drawn in or out, and "${move.on}" is a ${kind}.`);
        } else if (move.how === "type" && kind !== "text" && kind !== "code") {
          problems.push(
            `${at}: only a text or code is typed in or out, and "${move.on}" is a ${kind}.`,
          );
        }
      }
    }
    if (scene.type === "diagram") {
      const d = scene.diagram;
      const ids = idsOf(d);
      const items =
        d.kind === "sequence"
          ? d.messages.length
          : d.kind === "mindmap"
            ? ids.length
            : d.kind === "entities"
              ? d.entities.length
              : d.kind === "c4"
                ? d.rows.flat().length
                : ids.length;
      if (!ids.length || items > LIMITS.diagramItems) {
        problems.push(
          `${at}: a ${d.kind} diagram with ${items} items. Show 1 to ${LIMITS.diagramItems}; more than that is two scenes.`,
        );
      }
      if (new Set(ids).size !== ids.length) {
        problems.push(`${at}: two items of the diagram share an id.`);
      }
      if (!scene.steps.length || scene.steps.length > LIMITS.sketchSteps) {
        problems.push(`${at}: ${scene.steps.length} steps. Use 1 to ${LIMITS.sketchSteps}.`);
      }
      const shown = scene.steps.flatMap((step) => step.show);
      for (const id of new Set(shown)) {
        if (!ids.includes(id)) {
          problems.push(`${at}: a step shows "${id}", which is not an item of the diagram.`);
        }
      }
      for (const id of ids) {
        const times = shown.filter((each) => each === id).length;
        if (times !== 1) {
          problems.push(
            `${at}: "${id}" is ${times === 0 ? "never shown" : "shown more than once"}. Every item is shown by exactly one step.`,
          );
        }
      }
      if (d.kind === "sequence") {
        const actors = new Set(d.actors.map((actor) => actor.id));
        if (d.actors.length < 2 || d.actors.length > 5) {
          problems.push(`${at}: a sequence has 2 to 5 actors.`);
        }
        for (const message of d.messages) {
          if (!actors.has(message.from) || !actors.has(message.to)) {
            problems.push(
              `${at}: the message "${message.id}" goes from or to an actor that does not exist.`,
            );
          }
        }
      }
      if (d.kind === "gantt" && d.bars.some((bar) => !(bar.to > bar.from))) {
        problems.push(`${at}: every bar runs from a smaller "from" to a larger "to".`);
      }
      if (
        d.kind === "pie" &&
        (d.slices.length < 2 || d.slices.some((slice) => !(slice.value > 0)))
      ) {
        problems.push(`${at}: a pie has at least 2 slices, each with a value above 0.`);
      }
      if (
        d.kind === "quadrant" &&
        d.points.some((point) => point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1)
      ) {
        problems.push(`${at}: a point's "x" and "y" are shares from 0 to 1.`);
      }
      if (d.kind === "entities") {
        const known = new Set(d.entities.map((entity) => entity.id));
        if (
          d.entities.length > 4 ||
          d.entities.some((e) => e.fields.length > LIMITS.diagramFields)
        ) {
          problems.push(
            `${at}: at most 4 records with ${LIMITS.diagramFields} fields each fit beside each other.`,
          );
        }
        for (const link of d.links) {
          if (!known.has(link.from) || !known.has(link.to)) {
            problems.push(
              `${at}: the link "${link.from}-${link.to}" names a record that does not exist.`,
            );
          }
        }
      }
    }
    if (scene.type === "diagram" && scene.diagram.kind === "c4") {
      const d = scene.diagram;
      const known = new Set(d.rows.flat().map((element) => element.id));
      if (d.rows.length > 3 || d.rows.some((row) => !row.length || row.length > 4)) {
        problems.push(`${at}: a C4 diagram has at most 3 rows of 1 to 4 elements.`);
      }
      if (d.rows.flat().some((element) => words(element.about ?? "") > 8)) {
        problems.push(`${at}: what an element is "about" has at most 8 words.`);
      }
      for (const link of d.links) {
        if (!known.has(link.from) || !known.has(link.to) || link.from === link.to) {
          problems.push(
            `${at}: the link "${link.from}-${link.to}" needs two different elements that exist.`,
          );
        }
      }
      const held = new Set(d.boundary?.holds ?? []);
      const cells = d.rows.flatMap((row, r) => row.map((element, c) => ({ id: element.id, r, c })));
      const inside = cells.filter((cell) => held.has(cell.id));
      for (const cell of cells) {
        if (
          inside.length &&
          !held.has(cell.id) &&
          cell.r >= Math.min(...inside.map((each) => each.r)) &&
          cell.r <= Math.max(...inside.map((each) => each.r)) &&
          cell.c >= Math.min(...inside.map((each) => each.c)) &&
          cell.c <= Math.max(...inside.map((each) => each.c))
        ) {
          problems.push(
            `${at}: "${cell.id}" stands inside the boundary's frame but is not held by it. Move it to another row or to the end of its row.`,
          );
        }
      }
      for (const id of d.boundary?.holds ?? []) {
        if (!known.has(id)) {
          problems.push(`${at}: the boundary holds "${id}", which is not an element.`);
        }
      }
    }
    if (scene.type === "sketch") {
      const nodes = scene.rows.flatMap((row) => ("nodes" in row ? row.nodes : row));
      if (nodes.length > LIMITS.sketchNodes) {
        problems.push(`${at}: ${nodes.length} nodes. A diagram has at most ${LIMITS.sketchNodes}.`);
      }
      if (!scene.steps.length || scene.steps.length > LIMITS.sketchSteps) {
        problems.push(`${at}: ${scene.steps.length} steps. Use 1 to ${LIMITS.sketchSteps}.`);
      }
      try {
        layoutSketch(scene);
      } catch (error) {
        problems.push(`${at}: ${(error as Error).message}`);
      }
      const known = new Set([
        ...nodes.map((n) => n.id),
        ...(scene.lines ?? []).map((l) => `${l.from}-${l.to}`),
      ]);
      const shown = new Set(scene.steps.flatMap((step) => step.show));
      for (const id of shown) {
        if (!known.has(id)) {
          problems.push(`${at}: a step shows "${id}", which is not a node id or a "from-to" line.`);
        }
      }
      for (const id of known) {
        if (!shown.has(id)) {
          problems.push(`${at}: "${id}" is never shown by a step.`);
        }
      }
    }
  });
  return problems;
}
