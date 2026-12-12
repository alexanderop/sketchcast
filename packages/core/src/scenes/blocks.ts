// A scene assembled from blocks. Blocks are the shared pieces (code, text, an
// image, a list, a verdict); moves say what happens to a block while a sentence
// is spoken. The ready-made scene types cover the common cases. This one covers
// the rest: two things side by side, code that changes, a list that fills up.
import { codeToTokens, type BundledLanguage } from "shiki";
import type { Cue } from "../sound.ts";
import { margin, tall, theme, within } from "../theme.ts";
import type { ScenePlan } from "../timeline.ts";
import type { Block, BlocksScene } from "../types.ts";
import { clockOf, entrance, movesOf, plainMoves, pop } from "./moves.ts";
import { esc, fit, sceneFile, t } from "./shared.ts";

const LINE = 1.55;
const CHAR = 0.6;

type CodeBlock = Extract<Block, { block: "code" }>;

/** How many characters a typed entrance writes out. */
const blockChars = (block: Block) =>
  block.block === "code"
    ? Math.max(...block.code.split("\n").map((line) => line.length))
    : block.block === "text" || block.block === "verdict"
      ? block.text.length
      : 12;

/** One line of code that exists in at least one version of a block, and where it sits in each. */
interface CodeLine {
  html: string;
  at: (number | undefined)[];
}

/** Lines are matched by their text, so a line that stays moves and a line that changes is swapped. */
async function codeLines(block: CodeBlock, versions: string[]): Promise<CodeLine[]> {
  const lines = new Map<string, CodeLine>();
  for (const [version, code] of versions.entries()) {
    const { tokens } = await codeToTokens(code, {
      lang: block.lang as BundledLanguage,
      theme: theme.codeTheme,
    });
    const seen = new Map<string, number>();
    code.split("\n").forEach((text, row) => {
      const nth = seen.get(text) ?? 0;
      seen.set(text, nth + 1);
      const key = `${text}\u0000${nth}`;
      if (!lines.has(key)) {
        const html =
          tokens[row]!.map(
            (token) => `<span style="color:${token.color}">${esc(token.content)}</span>`,
          ).join("") || " ";
        lines.set(key, { html, at: versions.map(() => undefined) });
      }
      lines.get(key)!.at[version] = row;
    });
  }
  return [...lines.values()];
}

export async function blocksScene(
  scene: BlocksScene,
  plan: ScenePlan,
  id: string,
  asset: (path: string) => string,
  cue: Cue,
): Promise<string> {
  // A tall picture has no room for two columns: the right one goes under the left one.
  const split = scene.layout === "split" && !tall();
  const hasCode = scene.blocks.some((block) => block.block === "code");
  const el = (block: Block) => `${id}-${block.id}`;
  const clock = clockOf(plan);
  const at = clock.at;
  const moves = movesOf(scene.steps, plan);
  const firstMove = (block: Block) => moves.find((move) => move.on === block.id);

  const style: string[] = [];
  const timeline: string[] = [];
  const columns: { left: string[]; right: string[] } = { left: [], right: [] };

  // A block made of rows (a list, a terminal, a chart) fills up one row per "reveal" move.
  // Without such moves it is complete from the start, and `always` still animates the rows in.
  function reveal(
    block: Block,
    count: number,
    always: boolean,
    sound: "pop" | "key",
    appear: (n: number, when: number) => string[],
    takes: (n: number) => number = () => 0.25,
  ) {
    const reveals = moves.filter((move) => move.on === block.id && move.do === "reveal");
    if (!reveals.length) {
      if (always)
        for (let n = 0; n < count; n++)
          timeline.push(...appear(n, 0.25 + n * 0.18).map((line) => `    ${line}`));
      return;
    }
    // Rows revealed in the same sentence follow each other, each after the one before has landed.
    const busy = new Map<number, number>();
    reveals.slice(0, count).forEach((move, n) => {
      const wait = busy.get(move.step) ?? (move.step === 0 ? 0.2 : 0);
      busy.set(move.step, wait + takes(n));
      const when = move.after === undefined ? at(move.step) + wait : clock.when(move);
      cue(when + 0.12, sound);
      timeline.push(...appear(n, when).map((line) => `    ${line}`));
    });
    for (let n = reveals.length; n < count; n++)
      timeline.push(`    gsap.set("#${el(block)}-i${n}, #${el(block)}-n${n}", { opacity: 0 });`);
  }

  for (const [index, block] of scene.blocks.entries()) {
    const side =
      block.side ?? (split && index >= Math.ceil(scene.blocks.length / 2) ? "right" : "left");
    const room = split ? 760 : within(1420);
    let html = "";

    if (block.block === "code") {
      const versions = [
        block.code,
        ...moves
          .filter((move) => move.on === block.id && move.do === "morph")
          .map((move) => move.to!),
      ];
      const lines = await codeLines(block, versions);
      const size = fit(
        Math.max(...versions.flatMap((code) => code.split("\n").map((l) => l.length))),
        // A column is 760 wide: short lines may grow until they fill it, like the stacked layout.
        split ? 54 : 58,
        room,
        CHAR,
      );
      const rows = Math.max(...versions.map((code) => code.split("\n").length));
      const widest = Math.max(...versions.flatMap((code) => code.split("\n").map((l) => l.length)));
      style.push(`    #${el(block)} { position: relative; width: ${split ? Math.ceil(widest * size * CHAR) : room}px; height: ${Math.ceil(rows * size * LINE)}px; font-family: ${theme.codeFont}; font-size: ${size}px; line-height: ${LINE}; }
    #${el(block)} .ln { position: absolute; left: 0; top: 0; white-space: pre; }`);
      html = `<div id="${el(block)}">${lines.map((line, n) => `<span class="ln" id="${el(block)}-k${n}" data-edit="block:${block.id}:code" data-line="${(line.at[0] ?? -1) + 1}">${line.html}</span>`).join("")}</div>`;

      // Every line starts where its first version puts it. Lines of a later version wait there, unseen.
      // Set at once, not on the timeline: a paused timeline at second 0 does not apply a set placed at 0.
      lines.forEach((line, n) => {
        const first = line.at.find((row) => row !== undefined)!;
        timeline.push(
          `    gsap.set("#${el(block)}-k${n}", { y: ${(first * size * LINE).toFixed(1)}, opacity: ${line.at[0] === undefined ? 0 : 1} });`,
        );
      });
      let version = 0;
      for (const move of moves.filter((m) => m.on === block.id)) {
        const when = clock.when(move, move.step === 0 ? 0.6 : 0);
        if (move.do === "morph") {
          version++;
          cue(when + 0.1, "key");
          lines.forEach((line, n) => {
            const row = line.at[version];
            timeline.push(
              row === undefined
                ? `    tl.to("#${el(block)}-k${n}", { opacity: 0, duration: 0.25, ease: "power2.out" }, ${t(when)});`
                : `    tl.to("#${el(block)}-k${n}", { y: ${(row * size * LINE).toFixed(1)}, opacity: 1, duration: 0.5, ease: "power3.inOut" }, ${t(when)});`,
            );
          });
        }
        if (move.do === "highlight") {
          lines.forEach((line, n) => {
            const row = line.at[version];
            if (row !== undefined)
              timeline.push(
                `    tl.to("#${el(block)}-k${n}", { opacity: ${move.lines?.includes(row + 1) ? 1 : 0.28}, duration: 0.3, ease: "power2.out" }, ${t(when)});`,
              );
          });
        }
      }
    } else if (block.block === "text") {
      const kind = block.style ?? "loud";
      const text = kind === "loud" ? block.text.toUpperCase() : block.text;
      const size = fit(
        text.length,
        kind === "loud" ? (split ? 84 : 130) : split ? 56 : 76,
        room,
        kind === "mono" ? CHAR : 0.62,
      );
      const font =
        kind === "loud"
          ? `font-family: ${theme.loudFont}; font-weight: 900; color: #fff; -webkit-text-stroke: ${Math.round(size * 0.2)}px #000; paint-order: stroke fill;`
          : `font-family: ${kind === "hand" ? theme.handFont : theme.codeFont};`;
      style.push(
        `    #${el(block)} { ${font} font-size: ${size}px; line-height: 1.15; white-space: nowrap; }`,
      );
      html = `<div id="${el(block)}" data-edit="block:${block.id}:text">${esc(text)}</div>`;
    } else if (block.block === "image") {
      if (block.logo) {
        const side = split ? 220 : 300;
        style.push(`    #${el(block)} { width: ${side}px; height: ${side}px; }
    #${el(block)} img { display: block; width: 100%; height: 100%; object-fit: contain; }`);
      } else if (block.frame === false) {
        const width = split ? 760 : within(1400);
        style.push(`    #${el(block)} { width: ${width}px; height: ${Math.round((width * 9) / 16)}px; }
    #${el(block)} img { display: block; width: 100%; height: 100%; object-fit: contain; }`);
      } else {
        const width = split ? 760 : within(1180);
        style.push(`    #${el(block)} { width: ${width}px; height: ${Math.round((width * 9) / 16)}px; border-radius: 16px; overflow: hidden; box-shadow: 0 0 0 2px ${theme.box}; }
    #${el(block)} img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: top; }`);
      }
      html = `<div id="${el(block)}"><img src="${asset(block.image)}" alt="" /></div>`;
    } else if (block.block === "list") {
      const size = fit(
        Math.max(...block.items.map((item) => item.length)),
        split ? 44 : 60,
        room - 40,
        CHAR,
      );
      style.push(`    #${el(block)} { display: flex; flex-direction: column; align-items: flex-start; gap: ${Math.round(size * 0.5)}px; font-family: ${theme.codeFont}; font-size: ${size}px; }
    #${el(block)} .item { padding: 2px 16px; border-radius: 8px; background: #0b0d11; color: #8fe3b0; white-space: nowrap; }`);
      html = `<div id="${el(block)}">${block.items.map((item, n) => `<span class="item" id="${el(block)}-i${n}" data-edit="block:${block.id}:items" data-line="${n + 1}">${esc(item)}</span>`).join("")}</div>`;
      reveal(block, block.items.length, false, "pop", (n, when) => [
        `tl.fromTo("#${el(block)}-i${n}", { opacity: 0, x: -24 }, { opacity: 1, x: 0, duration: 0.3, ease: "power3.out" }, ${t(when)});`,
      ]);
    } else if (block.block === "terminal") {
      const size = fit(
        Math.max(...block.lines.map((line) => line.length)),
        split ? 34 : 46,
        room - 96,
        CHAR,
      );
      style.push(`    #${el(block)} { width: ${room}px; border-radius: 18px; background: #0b0d11; box-shadow: 0 0 0 2px ${theme.box}; font-family: ${theme.codeFont}; font-size: ${size}px; line-height: 1.6; }
    #${el(block)} .bar { display: flex; gap: 12px; padding: 20px 24px 6px; }
    #${el(block)} .bar i { width: 18px; height: 18px; border-radius: 50%; background: ${theme.box}; }
    #${el(block)} .body { display: flex; flex-direction: column; align-items: flex-start; padding: 12px 48px 34px; }
    #${el(block)} .row { white-space: pre; color: #9aa3b2; }
    #${el(block)} .row.cmd { color: ${theme.ink}; }
    #${el(block)} .row.cmd b { color: ${theme.accent}; font-weight: 700; }`);
      const rows = block.lines.map((line, n) => {
        const command = line.startsWith("$ ");
        return `<span class="row${command ? " cmd" : ""}" id="${el(block)}-i${n}" data-edit="block:${block.id}:lines" data-line="${n + 1}">${command ? `<b>$ </b>${esc(line.slice(2))}` : esc(line) || " "}</span>`;
      });
      html = `<div id="${el(block)}"><div class="bar"><i></i><i></i><i></i></div><div class="body">${rows.join("")}</div></div>`;
      // A command is typed out. Its output just appears.
      const typing = (line: string) => Math.min(1.2, line.length * 0.035);
      reveal(
        block,
        block.lines.length,
        false,
        "key",
        (n, when) => {
          const line = block.lines[n]!;
          return line.startsWith("$ ")
            ? [
                `tl.fromTo("#${el(block)}-i${n}", { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: ${t(typing(line))}, ease: "steps(${line.length})" }, ${t(when)});`,
              ]
            : [
                `tl.fromTo("#${el(block)}-i${n}", { opacity: 0 }, { opacity: 1, duration: 0.2, ease: "power2.out" }, ${t(when)});`,
              ];
        },
        (n) => (block.lines[n]!.startsWith("$ ") ? typing(block.lines[n]!) + 0.2 : 0.2),
      );
    } else if (block.block === "tree") {
      const depth = (line: string) => Math.floor((line.length - line.trimStart().length) / 2);
      const size = fit(
        Math.max(...block.lines.map((line) => line.trim().length + depth(line) * 2 + 2)),
        split ? 40 : 54,
        room,
        CHAR,
      );
      style.push(`    #${el(block)} { display: flex; flex-direction: column; align-items: flex-start; font-family: ${theme.codeFont}; font-size: ${size}px; line-height: 1.5; }
    #${el(block)} .row { white-space: pre; }
    #${el(block)} .row.dir { color: ${theme.accent}; font-weight: 700; }
    #${el(block)} .row u { text-decoration: none; color: #7c8798; }`);
      html = `<div id="${el(block)}">${block.lines
        .map((line, n) => {
          const name = line.trim();
          return `<span class="row${name.endsWith("/") ? " dir" : ""}" id="${el(block)}-i${n}" data-edit="block:${block.id}:lines" data-line="${n + 1}"><u>${"│ ".repeat(depth(line))}</u>${esc(name)}</span>`;
        })
        .join("")}</div>`;
      for (const move of moves.filter((m) => m.on === block.id && m.do === "highlight")) {
        block.lines.forEach((_, n) =>
          timeline.push(
            `    tl.to("#${el(block)}-i${n}", { opacity: ${move.lines?.includes(n + 1) ? 1 : 0.28}, duration: 0.3, ease: "power2.out" }, ${t(clock.when(move, move.step === 0 ? 0.6 : 0))});`,
          ),
        );
      }
    } else if (block.block === "chart") {
      const size = split ? 38 : 58;
      const top = Math.max(...block.bars.map((bar) => bar.value));
      const low = Math.min(...block.bars.map((bar) => bar.value));
      const marked = block.best === "low" ? low : block.best === "high" ? top : undefined;
      const labels =
        Math.round(Math.max(...block.bars.map((bar) => bar.label.length)) * size * CHAR) + 30;
      const track = room - labels - Math.round(size * CHAR * 9);
      style.push(`    #${el(block)} { display: grid; grid-template-columns: ${labels}px auto; row-gap: ${Math.round(size * 0.7)}px; align-items: center; font-family: ${theme.codeFont}; font-size: ${size}px; }
    #${el(block)} .row { display: contents; }
    #${el(block)} .name { white-space: nowrap; }
    #${el(block)} .value { display: flex; align-items: center; gap: 20px; white-space: nowrap; font-weight: 700; }
    #${el(block)} .bar { height: ${Math.round(size * 1.15)}px; border-radius: 8px; background: #5a6472; }
    #${el(block)} .best .bar { background: ${theme.accent}; }
    #${el(block)} .best .num { color: ${theme.accent}; }`);
      html = `<div id="${el(block)}">${block.bars.map((bar, n) => `<div class="row${bar.value === marked ? " best" : ""}"><span class="name" id="${el(block)}-n${n}" data-edit="block:${block.id}:bars" data-line="${n + 1}">${esc(bar.label)}</span><span class="value" id="${el(block)}-i${n}"><span class="bar" id="${el(block)}-b${n}" style="width: ${Math.max(8, Math.round((track * bar.value) / top))}px"></span><span class="num">${bar.value}${esc(block.unit ?? "")}</span></span></div>`).join("")}</div>`;
      reveal(block, block.bars.length, true, "pop", (n, when) => [
        `tl.fromTo("#${el(block)}-b${n}", { scaleX: 0 }, { scaleX: 1, transformOrigin: "left center", duration: 0.6, ease: "power3.out" }, ${t(when)});`,
        `tl.fromTo("#${el(block)}-i${n} .num", { opacity: 0 }, { opacity: 1, duration: 0.25, ease: "power2.out" }, ${t(when + 0.35)});`,
        `tl.fromTo("#${el(block)}-n${n}", { opacity: 0 }, { opacity: 1, duration: 0.25, ease: "power2.out" }, ${t(when)});`,
      ]);
    } else {
      const size = split ? 56 : 84;
      const icon = block.ok
        ? `<rect width="96" height="96" rx="18" fill="${theme.good}"/><path d="M24 50l16 16 32-36" fill="none" stroke="#fff" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>`
        : `<rect width="96" height="96" rx="18" fill="${theme.bad}"/><path d="M28 28l40 40M68 28l-40 40" fill="none" stroke="#fff" stroke-width="11" stroke-linecap="round"/>`;
      style.push(
        `    #${el(block)} { display: flex; align-items: center; gap: ${Math.round(size * 0.36)}px; font-family: ${theme.loudFont}; font-weight: 900; font-size: ${size}px; color: #fff; -webkit-text-stroke: ${Math.round(size * 0.19)}px #000; paint-order: stroke fill; white-space: nowrap; }`,
      );
      html = `<div id="${el(block)}"><svg width="${Math.round(size * 1.14)}" height="${Math.round(size * 1.14)}" viewBox="0 0 96 96">${icon}</svg><span data-edit="block:${block.id}:text">${esc(block.text)}</span></div>`;
    }
    // The wrapper is what a nudge and a `move` push around; the block inside keeps its entrance.
    const wrapper = `#${el(block)}-w`;
    const nudged = block.nudge !== undefined && !tall();
    columns[split ? side : "left"].push(
      `      <div id="${el(block)}-w" data-place="block:${block.id}" data-edit="block:${block.id}"${nudged ? " data-layout-allow-overlap" : ""}>${html}</div>`,
    );
    if (nudged)
      timeline.push(
        `    gsap.set("${wrapper}", { x: ${Math.round(block.nudge!.x * theme.width)}, y: ${Math.round(block.nudge!.y * theme.height)} });`,
      );

    // The moves every kind of block understands.
    const own = moves.filter((m) => m.on === block.id);
    const first = firstMove(block);
    const target = `#${el(block)}`;
    for (const move of own) {
      const when = clock.when(move);
      if (move.do === "enter") {
        // In the first step a block slides in already visible, so the scene never opens empty.
        timeline.push(
          move.how !== undefined && move.how !== "draw"
            ? `    ${entrance(move.how, target, when, blockChars(block), move)}`
            : move.step === 0 && move.after === undefined
              ? `    tl.fromTo("${target}", { x: -40 }, { x: 0, duration: 0.45, ease: "power3.out" }, 0);`
              : `    ${entrance("rise", target, when, 12, move)}`,
        );
        if (block.block === "code" || move.how === "type") cue(when + 0.12, "key");
      }
      if (move.do === "pop") timeline.push(pop(target, when, cue));
    }
    timeline.push(
      ...plainMoves(
        own,
        target,
        wrapper,
        clock,
        (place) => ({
          // A tall picture stacks its blocks, so only the wide one is pushed around.
          ...(place.x === undefined || tall() ? {} : { x: place.x * theme.width }),
          ...(place.y === undefined || tall() ? {} : { y: place.y * theme.height }),
          ...(place.scale === undefined ? {} : { scale: place.scale }),
          ...(place.turn === undefined ? {} : { rotation: place.turn }),
          ...(place.opacity === undefined ? {} : { opacity: place.opacity }),
        }),
        blockChars(block),
      ),
    );
    // A block with no way in is simply there from the start.
    if (!first || !["enter", "pop"].includes(first.do)) {
      timeline.unshift(
        `    tl.fromTo("#${el(block)}", { x: -40 }, { x: 0, duration: 0.45, ease: "power3.out" }, 0);`,
      );
    }
  }

  style.unshift(`    #${id}-stage { position: absolute; inset: 0; display: flex; ${split ? "flex-direction: row; align-items: center; justify-content: center; gap: 80px;" : `flex-direction: column; justify-content: center; align-items: ${hasCode ? "flex-start" : "center"}; gap: 70px; padding-left: ${hasCode ? margin(250) : 0}px;`} }
    .${id}-col { display: flex; flex-direction: column; align-items: flex-start; gap: 50px; }`);
  const content = split
    ? `      <div class="${id}-col">\n${columns.left.join("\n")}\n      </div>\n      <div class="${id}-col">\n${columns.right.join("\n")}\n      </div>`
    : columns.left.join("\n");

  return sceneFile(
    id,
    plan.duration,
    style.join("\n"),
    `    <div id="${id}-stage" class="clip" data-start="0" data-duration="${plan.duration}" data-track-index="1">\n${content}\n    </div>`,
    timeline.join("\n"),
  );
}
