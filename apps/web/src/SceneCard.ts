// A scene at thumbnail size, drawn from its data: real code, the real claim, the real screenshot.
// A view function, with no state. Its root has `data-c="SceneCard"`, so the caller's scoped CSS
// stops at it; the card fills the box the caller gives it.

// Usage: h.div.class("thumb").children(SceneCard(h, { name: state.name, scene }))
import type { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";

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
  if (canvas) {
    // A canvas is shown as its items where they are placed, as plain marks.
    return [
      h.div.class("board").children(
        (canvas.items ?? []).slice(0, 12).map((item) =>
          h.i
            .key(item.id)
            .class(item.is)
            .style({
              left: `${Math.min(item.x, item.x + item.w) * 100}%`,
              top: `${Math.min(item.y, item.y + item.h) * 100}%`,
              width: `${Math.max(0.02, Math.abs(item.w)) * 100}%`,
              height: `${Math.max(0.02, Math.abs(item.h)) * 100}%`,
            }),
        ),
      ),
    ];
  }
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
