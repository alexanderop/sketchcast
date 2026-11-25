import { existsSync } from "node:fs";
import { join } from "node:path";
import { layoutSketch } from "./sketch/diagramLayout.ts";
import { LIMITS } from "./limits.ts";
import { scenesOf, type Video } from "./types.ts";

export { LIMITS };

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/** Problems with a script. An empty list means it can be built. With `dir`, files the script names are checked too. */
export function checkVideo(video: Video, dir?: string): string[] {
  const problems: string[] = [];
  if (!video.parts?.length || !scenesOf(video).length) {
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
  scenesOf(video).forEach((scene, i) => {
    const at = `Scene ${i + 1} (${scene.type})`;
    const spoken = scene.type === "sketch" || scene.type === "blocks" ? scene.steps : [scene];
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
      for (const move of scene.steps.flatMap((step) => step.moves ?? [])) {
        if (!ids.has(move.on)) {
          problems.push(`${at}: a move is on "${move.on}", which is not a block in this scene.`);
        } else if (move.do === "morph" && !codeOf.has(move.on)) {
          problems.push(`${at}: "morph" only works on a code block, and "${move.on}" is not one.`);
        } else if (move.do === "highlight" && !["code", "tree"].includes(kindOf.get(move.on)!)) {
          problems.push(
            `${at}: "highlight" works on a code block or a file tree, and "${move.on}" is neither.`,
          );
        } else if (move.do === "highlight" && !move.lines?.length) {
          problems.push(`${at}: a highlight on "${move.on}" needs "lines", counted from 1.`);
        } else if (
          move.do === "reveal" &&
          !["list", "terminal", "chart"].includes(kindOf.get(move.on)!)
        ) {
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
