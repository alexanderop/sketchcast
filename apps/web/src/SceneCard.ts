// A scene at thumbnail size, drawn from its data: real code, the real claim, the real screenshot.
// A view function, with no state. Its root has `data-c="SceneCard"`, so the caller's scoped CSS
// stops at it; the card fills the box the caller gives it.

// Usage: h.div.class("thumb").children(SceneCard(h, { name: state.name, scene }))
import type { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";

import { illustration } from "@sketchcast/core/sketch/illustrations";
import { CANVAS_FONTS, colorValue } from "@sketchcast/core/canvasLook";
import type { CanvasItem } from "@sketchcast/contracts/video";

import { SceneData, sceneAs } from "./domain/Draft.ts";
import "./SceneCard.css";

export const SceneCardProps = Schema.Struct({
  // The video's name, for the media URLs of a screenshot or a recording.
  name: Schema.String,
  scene: SceneData,
});
export type SceneCardProps = typeof SceneCardProps.Type;

interface LooseBlock {
  readonly block?: string;
  readonly code?: string;
  readonly lines?: ReadonlyArray<string>;
  readonly text?: string;
  readonly items?: ReadonlyArray<string>;
  readonly bars?: ReadonlyArray<{ readonly label: string }>;
}

interface LooseNode {
  readonly id: string;
  readonly text: string;
  readonly box?: boolean;
  readonly accent?: boolean;
}

// The nodes of a diagram, whatever shape its rows are stored in (as `nodesOf` in scenes.ts).
const nodesOf = (rows: ReadonlyArray<unknown>): ReadonlyArray<LooseNode> =>
  rows.flatMap((row) =>
    Array.isArray(row)
      ? (row as ReadonlyArray<LooseNode>)
      : ((row as { readonly nodes?: ReadonlyArray<LooseNode> }).nodes ?? []),
  );

const Lines = <M>(
  h: Html.H<M>,
  lines: ReadonlyArray<string>,
  dim: (index: number) => boolean = () => false,
) =>
  h.pre.children(
    lines.slice(0, 4).map((line, i) =>
      h.span
        .key(String(i))
        .class(dim(i) && "dim")
        .children(`${line || " "}\n`),
    ),
  );

const percent = (share: number) => `${share * 100}%`;

interface LooseMove {
  readonly on?: string;
  readonly do?: string;
  readonly with?: string;
}

// The items on a canvas when its last sentence ends: what left or was swapped out is gone, and
// what was swapped in is there. That picture stands for the scene.
const lastPicture = (
  items: ReadonlyArray<CanvasItem>,
  steps: ReadonlyArray<{ readonly moves?: ReadonlyArray<LooseMove> | undefined }>,
): ReadonlyArray<CanvasItem> => {
  const gone = new Set<string>();
  for (const step of steps)
    for (const move of step.moves ?? []) {
      if (move.on === undefined) continue;
      if (move.do === "enter" || move.do === "pop") gone.delete(move.on);
      if (move.do === "leave") gone.add(move.on);
      if (move.do === "swap") {
        gone.add(move.on);
        if (move.with !== undefined) gone.delete(move.with);
      }
    }
  return items.filter((item) => !gone.has(item.id));
};

// The board in small, in the units of a 16:9 picture.
const BW = 160;
const BH = 90;

const fontOf = (item: CanvasItem) =>
  item.is === "code" ? CANVAS_FONTS.mono.family : CANVAS_FONTS[item.font ?? "hand"].family;

// A font size that keeps `text` on one line inside `width`, at most `most`.
const fitted = (text: string, width: number, most: number, letter = 0.56) =>
  Math.max(1.6, Math.min(most, width / Math.max(1, text.length * letter)));

const Board = <M>(h: Html.H<M>, name: string, items: ReadonlyArray<CanvasItem>) =>
  h.svg
    .class("board")
    .attrs({ viewBox: `0 0 ${BW} ${BH}`, "aria-hidden": "true" })
    .children(items.slice(0, 12).map((item) => Item(h, name, item)));

const Item = <M>(h: Html.H<M>, name: string, item: CanvasItem) => {
  const color = colorValue(item.color);
  const x = Math.min(item.x, item.x + item.w) * BW;
  const y = Math.min(item.y, item.y + item.h) * BH;
  const w = Math.abs(item.w) * BW;
  const ht = Math.abs(item.h) * BH;
  const stroke = {
    stroke: color,
    "stroke-width": item.stroke === "bold" ? "1.3" : item.stroke === "thin" ? "0.5" : "0.8",
    "stroke-dasharray": item.dash ? "2.5 1.5" : undefined,
    "stroke-linecap": "round",
  };
  const fill = item.fill === "solid" ? color : item.fill === true ? color : "none";
  const shade = { fill, "fill-opacity": item.fill === true ? "0.18" : "1" };
  const look = { opacity: item.opacity === undefined ? undefined : String(item.opacity) };
  const words = (text: string | undefined) => {
    const first = text?.split("\n")[0] ?? "";
    if (first === "") return undefined;
    return h.svgText
      .attrs({
        x: String(x + w / 2),
        y: String(y + ht / 2),
        "text-anchor": "middle",
        "dominant-baseline": "central",
        "font-size": String(fitted(first, w * 0.9, ht * 0.45)),
        "font-family": fontOf(item),
        fill: item.fill === "solid" ? "#13171d" : color,
      })
      .children(first);
  };
  const group = h.g.key(item.id).attrs(look);
  if (item.art)
    return group.children(
      h.image.attrs({
        href:
          "data:image/svg+xml;charset=utf-8," + encodeURIComponent(illustration(item.art, color)),
        x: String(x),
        y: String(y),
        width: String(w),
        height: String(ht),
        transform: "rotate(" + (item.turn ?? 0) + " " + (x + w / 2) + " " + (y + ht / 2) + ")",
      }),
    );
  if (item.is === "rect") {
    const round = item.corner === "pill" ? ht / 2 : item.corner === "round" ? 3 : 0.6;
    return group.children(
      h.rect.attrs({
        x: String(x),
        y: String(y),
        width: String(w),
        height: String(ht),
        rx: String(round),
        ...stroke,
        ...shade,
      }),
      words(item.text),
    );
  }
  if (item.is === "ellipse")
    return group.children(
      h.ellipse.attrs({
        cx: String(x + w / 2),
        cy: String(y + ht / 2),
        rx: String(w / 2),
        ry: String(ht / 2),
        ...stroke,
        ...shade,
      }),
      words(item.text),
    );
  if (item.is === "line" || item.is === "arrow") {
    const x1 = item.x * BW;
    const y1 = item.y * BH;
    const x2 = (item.x + item.w) * BW;
    const y2 = (item.y + item.h) * BH;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const head = (turn: number) =>
      `${x2 - 4 * Math.cos(angle + turn)},${y2 - 4 * Math.sin(angle + turn)}`;
    return group.children(
      h.line.attrs({
        x1: String(x1),
        y1: String(y1),
        x2: String(x2),
        y2: String(y2),
        ...stroke,
      }),
      item.is === "arrow" &&
        h.polyline.attrs({
          points: `${head(0.5)} ${x2},${y2} ${head(-0.5)}`,
          fill: "none",
          ...stroke,
          "stroke-dasharray": undefined,
        }),
    );
  }
  if (item.is === "pen") {
    const points = item.points ?? [];
    const pairs: string[] = [];
    for (let i = 0; i + 1 < points.length; i += 2)
      pairs.push(`${x + (points[i] ?? 0) * w},${y + (points[i + 1] ?? 0) * ht}`);
    return group.children(
      h.polyline.attrs({
        points: pairs.join(" "),
        "stroke-linejoin": "round",
        ...stroke,
        fill: item.fill === "solid" ? color : "none",
      }),
    );
  }
  if (item.is === "image")
    return group.children(
      item.image
        ? h.image.attrs({
            href: `/media/${name}/file/${item.image}`,
            x: String(x),
            y: String(y),
            width: String(w),
            height: String(ht),
            preserveAspectRatio: "xMidYMid slice",
          })
        : h.rect.attrs({
            x: String(x),
            y: String(y),
            width: String(w),
            height: String(ht),
            fill: "#2c3034",
          }),
    );
  // A text or code: its lines, each as large as fits the item's height and width.
  const lines = (item.text ?? "").split("\n").slice(0, 5);
  const code = item.is === "code";
  const step = ht / Math.max(1, lines.length);
  const longest = lines.reduce((a, b) => (b.length > a.length ? b : a), "");
  const size = fitted(longest, w, step * (code ? 0.7 : 0.85), code ? 0.6 : 0.56);
  const anchor = item.align === "center" ? "middle" : item.align === "right" ? "end" : "start";
  const at = anchor === "middle" ? x + w / 2 : anchor === "end" ? x + w : x;
  return group.children(
    h.svgText
      .attrs({
        "font-size": String(size),
        "font-family": fontOf(item),
        "font-weight": item.weight === "bold" ? "700" : undefined,
        "text-anchor": anchor,
        fill: code ? "#c9b8ff" : color,
      })
      .children(
        lines.map((text, i) =>
          h.tspan
            .key(String(i))
            .attrs({
              x: String(at),
              y: String(y + step * (i + 0.5)),
              "dominant-baseline": "central",
            })
            .children(text || " "),
        ),
      ),
  );
};

const content = <M>(h: Html.H<M>, { name, scene }: SceneCardProps) => {
  const code = sceneAs(scene, "code");
  if (code) {
    const focus = code.focus;
    return [
      Lines(h, String(code.code ?? "").split("\n"), (i) => !!focus && !focus.includes(i + 1)),
      code.verdict && h.i.class("dot", code.verdict.ok && "ok"),
    ];
  }
  const statement = sceneAs(scene, "statement");
  if (statement) return [h.span.class("loud").children(String(statement.text ?? ""))];
  if (scene.type === "camera")
    return [h.span.class("word").children("on camera"), h.i.class("rec")];
  const keyword = sceneAs(scene, "keyword");
  if (keyword) return [h.span.class("word").children(String(keyword.text ?? ""))];
  const shot = sceneAs(scene, "shot");
  if (shot) {
    const image = shot.image ? `/media/${name}/file/${String(shot.image)}` : "";
    const focus = shot.focus;
    return [
      image !== "" && h.img.attrs({ src: image, alt: "", loading: "lazy" }),
      focus &&
        h.span.class("region").style({
          left: percent(focus.x),
          top: percent(focus.y),
          width: percent(focus.w),
          height: percent(focus.h),
        }),
    ];
  }
  const cuts = sceneAs(scene, "cuts");
  if (cuts) {
    // The first still stands for the scene, with how many pictures it holds.
    const all = cuts.cuts ?? [];
    const still = all.find((cut) => cut.image)?.image;
    return [
      still !== undefined &&
        h.img.attrs({ src: `/media/${name}/file/${still}`, alt: "", loading: "lazy" }),
      h.span.class("word").children(`${all.length} cuts`),
    ];
  }
  const clip = sceneAs(scene, "clip");
  if (clip) {
    const src = clip.video ? `/media/${name}/file/${clip.video}#t=${(clip.from ?? 0) + 1}` : "";
    return [
      src !== "" && h.video.attrs({ src, preload: "metadata" }).attr("muted", ""),
      h.i.class("rec"),
    ];
  }
  const blocks = sceneAs(scene, "blocks");
  if (blocks) {
    // A blocks scene is shown by its first piece of code, or its first text.
    const all = (blocks.blocks ?? []) as ReadonlyArray<LooseBlock>;
    const lead = all.find((block) => block.block === "code") ?? all[0];
    if (!lead) return [];
    return [
      lead.block === "code"
        ? Lines(h, String(lead.code).split("\n"))
        : lead.lines
          ? Lines(h, lead.lines)
          : h.span
              .class("word")
              .children(
                lead.text ??
                  lead.items?.[0] ??
                  lead.bars?.map((bar) => bar.label).join(" vs ") ??
                  "",
              ),
      blocks.layout === "split" && h.i.class("half"),
    ];
  }
  const canvas = sceneAs(scene, "canvas");
  if (canvas) return [Board(h, name, lastPicture(canvas.items ?? [], canvas.steps ?? []))];
  const diagram = sceneAs(scene, "diagram");
  if (diagram) {
    // Named by its kind and its title, as its picture is drawn only when the video is built.
    return [h.span.class("word").children(diagram.title ?? diagram.diagram?.kind ?? "diagram")];
  }
  const sketch = sceneAs(scene, "sketch");
  if (sketch) {
    return [
      h.div.class("nodes").children(
        nodesOf(sketch.rows ?? [])
          .slice(0, 4)
          .map((node) =>
            h.span
              .key(node.id)
              .class(node.box && "box", node.accent && "accent")
              .children(node.text.split("\n")[0] ?? ""),
          ),
      ),
    ];
  }
  return [];
};

export const SceneCard = <M>(h: Html.H<M>, props: SceneCardProps) =>
  h.div.attr("data-c", "SceneCard").class("card", props.scene.type).children(content(h, props));
