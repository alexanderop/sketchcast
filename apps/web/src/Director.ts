import * as UI from "./ui/Controls.ts";
import { easeCurve } from "@sketchcast/core/ease";
import { SceneCard } from "./SceneCard.ts";
import { cueWords, estimated } from "@sketchcast/core/cues";
import { EASES } from "@sketchcast/contracts/video";
import { art } from "@sketchcast/core/ink";
import { illustration } from "@sketchcast/core/sketch/illustrations";
import { LIMITS } from "./scenes.ts";
import { illustrations, expressions, type Lens } from "@sketchcast/contracts/director";
import { EditorDef, EditorMessage, type EditorModel } from "./Editor.def.ts";
import { sceneAs, setField, type DraftVideo } from "./domain/Draft.ts";
import { scenesOf, isBusy } from "./Editor.logic.ts";
import { stepAt } from "./Monitor.logic.ts";
import { regionAttrs } from "./regions.logic.ts";
import * as Layout from "./ui/Layout.ts";

// Do not rebuild vector previews on every playhead tick.
const gallery = illustrations.map((kind) => ({
  kind,
  src: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(illustration({ kind }, "#6de5cf")),
}));
const clean = (value: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined));
export const storyboard = EditorDef.fragment((h, model: EditorModel, draft: DraftVideo) => {
  const scenes = scenesOf(draft);
  const busy = isBusy(model);
  return Layout.Panel(h, "middle")
    .attrs(regionAttrs("picture"))
    .children(
      Layout.PanelHeader(h).children(
        "Storyboard",
        h.span.class("meta").children(scenes.length + " scenes · layout sketches"),
        h.span.class("grow"),
        UI.Button(h, "ghost")
          .disabled(busy || model.drafting.agentWorking || !scenes[model.selectedScene])
          .on("click", EditorMessage.ClickedSceneAction({ label: "Visual ideas" }))
          .children("Suggest visuals"),
        UI.Button(h, "solid")
          .on("click", EditorMessage.ChoseWorkspace({ workspace: "timing" }))
          .children("Edit selected shot"),
      ),
      Layout.ScrollArea(h, "normal")
        .class("story-grid")
        .children(
          scenes.map((scene, index) => {
            const approved = scene["approved"] === true;
            const change = (key: string, value: unknown) =>
              EditorMessage.RequestedChangeSceneTimeline({
                scene: index,
                data: setField(scene, key, value),
              });
            const duration = model.program?.scenes[index]?.duration;
            const number = String(index + 1).padStart(2, "0");
            return h.article
              .key(String(index))
              .class("story-tile", model.selectedScene === index && "current")
              .children(
                h.button
                  .class("board-select")
                  .attr("aria-pressed", String(index === model.selectedScene))
                  .attr("aria-label", "Select shot " + number)
                  .on("click", EditorMessage.SelectedOutlineScene({ index }))
                  .children(
                    h.div
                      .class("board-preview")
                      .children(SceneCard(h, { scene, name: model.state?.name ?? "" })),
                    h.span
                      .class("board-index")
                      .children(
                        number + "   /   " + scene.type,
                        h.span.class("grow"),
                        duration ? duration.toFixed(1) + " s" : "",
                      ),
                  ),
                h.p.children(scene.say ?? scene.steps?.map((step) => step.say).join(" ") ?? ""),
                UI.Input(h)
                  .attr("aria-label", "Visual direction " + number)
                  .attr("placeholder", "Add visual direction…")
                  .value(String(scene["intent"] ?? ""))
                  .disabled(busy)
                  .on("change", ({ value }) => change("intent", value.trim() || undefined)),
                h.div.class("row").children(
                  UI.Button(h, approved ? "solid" : "ghost")
                    .attr("aria-pressed", String(approved))
                    .attr("title", "Protect this scene from AI edits and motion regeneration")
                    .disabled(busy)
                    .on("click", change("approved", approved ? undefined : true))
                    .children(approved ? "Approved" : "Approve"),
                  h.span.class("grow"),
                  [-1, 1].map((by) =>
                    UI.Button(h, "ghost")
                      .key(String(by))
                      .attr("aria-label", `Move shot ${number} ${by < 0 ? "earlier" : "later"}`)
                      .disabled(busy || !scenes[index + by])
                      .on(
                        "click",
                        EditorMessage.RequestedPlaceTimelineScene({
                          from: index,
                          before: index + (by === 1 ? 2 : -1),
                        }),
                      )
                      .children(by < 0 ? "←" : "→"),
                  ),
                ),
              );
          }),
        ),
    );
});

export const motionPanel = EditorDef.fragment((h, model: EditorModel, draft: DraftVideo) => {
  const index = model.selectedScene;
  const scene = scenesOf(draft)[index];
  const canvas = scene && sceneAs(scene, "canvas");
  const { step, into } = stepAt(model.program, draft, index, model.time);
  const beat = canvas?.steps?.[step];
  const lens = beat?.lens;
  const update = (patch: Record<string, unknown>) =>
    EditorMessage.RequestedChangeSceneTimeline({
      scene: index,
      data: {
        ...scene!,
        steps: scene!.steps!.map((s, i) =>
          i === step ? { say: s.say, ...clean({ ...s, ...patch }) } : s,
        ),
      },
    });
  const frame = (patch: Partial<Omit<Lens, "cue">> & { cue?: string | undefined }) =>
    update({ lens: clean({ target: "*", zoom: 1, for: 0.85, ...lens, ...patch }) });
  const moves = beat?.moves ?? [];
  return Layout.Panel(h, "left")
    .attrs(regionAttrs("script"))
    .children(
      Layout.PanelHeader(h).children("Motion inspector"),
      Layout.ScrollArea(h, "normal")
        .class("lens-form")
        .children(
          h.span
            .class("meta")
            .children(`Shot ${index + 1}  /  Beat ${step + 1}  ·  +${into.toFixed(2)} s`),
          beat
            ? h.fieldset.disabled(isBusy(model)).children(
                h.p.children(beat.say),
                h.label.children(
                  "Camera target",
                  UI.Select(h)
                    .attr("aria-label", "Camera target")
                    .value(lens?.target ?? "")
                    .on("change", ({ value }) =>
                      value
                        ? frame({
                            target: value,
                            zoom: value === "*" ? 1 : Math.max(1.6, lens?.zoom ?? 2),
                          })
                        : update({ lens: undefined }),
                    )
                    .children(
                      h.option.attr("value", "").children("Keep previous framing"),
                      h.option.attr("value", "*").children("Whole frame"),
                      (canvas?.items ?? []).map((item) =>
                        h.option.key(item.id).attr("value", item.id).children(item.id),
                      ),
                    ),
                ),
                lens &&
                  h.div.class("lens-fields").children(
                    h.label.children(
                      "Start on",
                      UI.Select(h)
                        .attr("aria-label", "Camera cue")
                        .value(lens.cue ?? "")
                        .on("change", ({ value }) => frame({ cue: value || undefined }))
                        .children(
                          h.option.attr("value", "").children("Beat start"),
                          cueWords(beat.say).map((w) =>
                            h.option.key(w.word).attr("value", w.word).children(w.label),
                          ),
                        ),
                    ),
                    (["zoom", "for", "after"] as const).map((key) => {
                      const min = key === "zoom" ? 1 : key === "for" ? 0.1 : 0,
                        max = key === "after" ? 10 : 5;
                      return h.label.key(key).children(
                        key === "zoom" ? "Zoom ×" : key === "for" ? "Duration (s)" : "Delay (s)",
                        UI.Input(h)
                          .attrs({
                            type: "number",
                            min: String(min),
                            max: String(max),
                            step: "0.05",
                          })
                          .value(
                            String(Number((lens[key] ?? (key === "for" ? 0.85 : 0)).toFixed(2))),
                          )
                          .on("change", ({ value }) =>
                            frame({ [key]: Math.max(min, Math.min(max, Number(value))) }),
                          ),
                      );
                    }),
                    UI.Button(h, "ghost")
                      .on(
                        "click",
                        frame({ cue: undefined, after: Math.min(10, Number(into.toFixed(2))) }),
                      )
                      .children("Start at playhead"),
                  ),
                h.details.children(
                  h.summary.children("Illustrations"),
                  h.div.class("ink-library").children(
                    gallery.map(({ kind, src }) => {
                      const items = canvas?.items ?? [];
                      const backdrop = kind === "orbit";
                      let n = 1;
                      while (items.some((item) => item.id === kind + "-" + n)) n++;
                      const next = art(
                        kind + "-" + n,
                        kind,
                        [0.5, 0.5],
                        backdrop ? 1 : kind === "underline" ? 0.07 : 0.32,
                        "blue",
                      );
                      return h.button
                        .key(kind)
                        .class("ink-sample")
                        .attr("aria-label", "Add " + kind + " illustration")
                        .disabled(items.length >= LIMITS.canvasItems)
                        .on(
                          "click",
                          EditorMessage.RequestedChangeSceneTimeline({
                            scene: index,
                            data: setField(
                              scene!,
                              "items",
                              backdrop ? [next, ...items] : [...items, next],
                            ),
                          }),
                        )
                        .children(
                          h.img.attrs({
                            src,
                            alt: "",
                          }),
                          kind,
                        );
                    }),
                  ),
                  (canvas?.items ?? []).map(
                    (item) =>
                      item.art &&
                      ["agent", "astronaut", "database", "terminal", "server", "shield"].includes(
                        item.art.kind,
                      ) &&
                      h.label.key(item.id).children(
                        item.id + " state",
                        UI.Select(h)
                          .attr("aria-label", "State of " + item.id)
                          .value(item.art.state ?? "idle")
                          .on("change", ({ value }) =>
                            EditorMessage.RequestedChangeSceneTimeline({
                              scene: index,
                              data: setField(
                                scene!,
                                "items",
                                canvas?.items?.map((other) =>
                                  other.id === item.id
                                    ? { ...other, art: { ...item.art, state: value } }
                                    : other,
                                ),
                              ),
                            }),
                          )
                          .children(
                            expressions.map((state) =>
                              h.option.key(state).attr("value", state).children(state),
                            ),
                          ),
                      ),
                  ),
                ),
                h.details.children(
                  h.summary.children("Protect layers from AI edits"),
                  (canvas?.items ?? []).map((item) =>
                    h.label
                      .key(item.id)
                      .class("lock-layer")
                      .children(
                        UI.Checkbox(h)
                          .checked(item.locked === true)
                          .on("change", ({ checked }) =>
                            EditorMessage.RequestedChangeSceneTimeline({
                              scene: index,
                              data: setField(
                                scene!,
                                "items",
                                canvas?.items?.map((other) =>
                                  other.id === item.id
                                    ? clean({ ...other, locked: checked || undefined })
                                    : other,
                                ),
                              ),
                            }),
                          ),
                        item.id,
                      ),
                  ),
                ),
                h.strong.children("Layer keyframes"),
                canvas?.items
                  ?.filter((item) => moves.some((m) => m.on === item.id && m.do === "move"))
                  .map((item) => {
                    let x = item.x,
                      y = item.y;
                    const poses = [
                      { x, y },
                      ...(canvas.steps ?? []).slice(0, step + 1).flatMap((s) =>
                        estimated(s)
                          .toSorted((a, b) => (a.after ?? 0) - (b.after ?? 0))
                          .filter((m) => m.on === item.id && m.do === "move")
                          .map((m) => {
                            x = m.place?.x ?? x;
                            y = m.place?.y ?? y;
                            return { x, y };
                          }),
                      ),
                    ];
                    return h.svg
                      .key(item.id)
                      .attrs({ viewBox: "0 0 320 180", "aria-label": "Motion path for " + item.id })
                      .class("path-map")
                      .children(
                        h.polyline.attrs({
                          points: poses
                            .map((p) =>
                              [(p.x + item.w / 2) * 320, (p.y + item.h / 2) * 180].join(","),
                            )
                            .join(" "),
                          stroke: "currentColor",
                          fill: "none",
                        }),
                        poses.map((p, n) =>
                          h.rect.key(String(n)).attrs({
                            x: String(p.x * 320),
                            y: String(p.y * 180),
                            width: String(Math.max(4, item.w * 320)),
                            height: String(Math.max(4, item.h * 180)),
                            fill: "currentColor",
                            opacity: String((n + 1) / poses.length),
                          }),
                        ),
                      );
                  }),
                moves.length === 0 &&
                  h.p
                    .class("meta")
                    .children("Drag a layer later in the beat to record its position."),
                moves.map((move, i) => {
                  const change = (patch: Record<string, unknown>) =>
                    update({
                      moves: moves.map((m, n) => (n === i ? clean({ ...m, ...patch }) : m)),
                    });
                  return h.div
                    .key(String(i))
                    .class("move-row")
                    .children(
                      h.span.children(move.on + " · " + move.do),
                      ["enter", "move", "leave", "swap"].includes(move.do) &&
                        UI.Select(h)
                          .attr("aria-label", "Easing for " + move.on + " " + (i + 1))
                          .value(move.ease ?? "")
                          .on("change", ({ value }) => change({ ease: value || undefined }))
                          .children(
                            h.option.attr("value", "").children("Default"),
                            EASES.map((ease) =>
                              h.option.key(ease).attr("value", ease).children(ease),
                            ),
                          ),
                      (["after", "for"] as const).map((key) => {
                        if (key === "for" && !["enter", "move", "leave", "swap"].includes(move.do))
                          return null;
                        const min = key === "for" ? 0.1 : 0,
                          max = key === "for" ? 3 : 10;
                        const title = key === "for" ? "Duration" : "Delay";
                        return h.label.key(key).children(
                          title + " (s)",
                          UI.Input(h)
                            .attrs({
                              type: "number",
                              min: String(min),
                              max: String(max),
                              step: "0.05",
                              placeholder: "Default",
                              "aria-label": title + " for " + move.on + " " + (i + 1),
                            })
                            .value(String(move[key] ?? ""))
                            .on("change", ({ value }) =>
                              change({
                                [key]:
                                  value === ""
                                    ? undefined
                                    : Math.max(min, Math.min(max, Number(value))),
                              }),
                            ),
                        );
                      }),
                      move.ease &&
                        h.svg
                          .attrs({
                            viewBox: "0 0 124 40",
                            "aria-label": move.ease + " easing curve",
                          })
                          .class("curve")
                          .children(
                            h.polyline.attrs({
                              fill: "none",
                              stroke: "currentColor",
                              points: easeCurve(
                                move.ease,
                                move.do === "enter"
                                  ? "enter"
                                  : move.do === "leave"
                                    ? "leave"
                                    : "move",
                              )
                                .map(([x, y]) => [x * 120 + 2, 33 - 25 * y].join(","))
                                .join(" "),
                            }),
                          ),
                      move.do === "move" &&
                        (["x", "y", "scale", "opacity"] as const).map((key) =>
                          h.label.key(key).children(
                            key,
                            UI.Input(h)
                              .attrs({ type: "number", step: "0.01", placeholder: "Keep" })
                              .value(String(move.place?.[key]?.toFixed(2) ?? ""))
                              .on("change", ({ value }) =>
                                change({
                                  place: clean({
                                    ...move.place,
                                    [key]: value === "" ? undefined : Number(value),
                                  }),
                                }),
                              ),
                          ),
                        ),
                    );
                }),
              )
            : h.p.children(
                "Select a canvas shot for camera and layer controls. Use the timeline to select a beat.",
              ),
        ),
    );
});
