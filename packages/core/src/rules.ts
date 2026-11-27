import { existsSync } from "node:fs";
import { join } from "node:path";
import { layoutSketch } from "./sketch/diagramLayout.ts";
import { idsOf } from "./sketch/diagrams.ts";
import { LIMITS } from "./limits.ts";
import { scenesOf, type Graphic, type Video } from "./types.ts";

export { LIMITS };

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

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
  if (video.speed !== undefined && !(video.speed >= 0.8 && video.speed <= 1.5)) {
    problems.push(
      `"speed" is ${video.speed}. The AI voice can speak from 0.8 to 1.5 times as fast.`,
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
  scenesOf(video).forEach((scene, i) => {
    const at = `Scene ${i + 1} (${scene.type})`;
    const spoken =
      scene.type === "sketch" || scene.type === "diagram" || scene.type === "blocks"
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
