import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { BlocksFormEvents } from "./BlocksForm.def.ts";
import { BlocksForm } from "./BlocksForm.ts";
import { Camera, CameraEvents } from "./Camera.ts";
import type { SceneData } from "./domain/Draft.ts";
import { FileDrop, FileDropEvents } from "./FileDrop.ts";
import { demoCut, propsFor, showcase, sourceCut } from "./SceneForm.cases.ts";
import {
  PickField,
  SceneForm,
  SceneFormEvents,
  ShowClipFrame,
  TrackPicker,
  type SceneFormProps,
} from "./SceneForm.ts";

const field = (name: string) => Locator.attr("data-field", name);
const button = (name: string | RegExp) => HtmlLocator.role("button", { name });
const changed = (scene: SceneData) => SceneFormEvents.RequestedChange({ scene });
// The `n`th match of `locator`, from 0, where several controls share a name.
const nth = (locator: Locator.Locator, n: number): Locator.Locator => ({
  description: `${locator.description} #${n}`,
  all: (root) => locator.all(root).slice(n, n + 1),
});

const scene = (props: SceneFormProps) =>
  HtmlScene.make(SceneForm, props, {
    slots: (h) => ({ actions: [h.button.attr("type", "button").children("Rewrite")] }),
  });

const { code, shot, clip, cuts, diagram, blocks, statement, keyword, sketch } = showcase;

describe("SceneForm", () => {
  it.effect("names the scene, places the actions and shows the notes", () =>
    Effect.gen(function* () {
      const s = yield* scene(
        propsFor(statement, { notes: [{ kind: "problem", text: "Too many words" }] }),
      );
      s.expect(Locator.text("Scene 5 · Statement"))
        .toExist()
        .expect(button("Rewrite"))
        .toExist()
        .expect(Locator.text("Too many words"))
        .toHaveAttribute("class", "note problem");
    }),
  );

  describe("given a scene of several pictures", () => {
    const first = sourceCut;
    const second = demoCut;
    const textbox = (name: string) => HtmlLocator.role("textbox", { name });

    it.effect("asks for a picture's file, its word and the words over it", () =>
      Effect.gen(function* () {
        const s = yield* scene(propsFor(cuts));
        s.expect(Locator.text("Scene 5 · Fast cuts"))
          .toExist()
          // The first picture is there from the start, so it has no word to come in on.
          .expect(textbox("Comes in on the word of picture 1"))
          .toBeAbsent()
          .type(textbox("Comes in on the word of picture 2"), "how")
          .emitted(changed({ ...cuts, cuts: [first, { ...second, on: "how" }] }))
          .type(textbox("Loud words of picture 1"), "at last")
          .emitted(changed({ ...cuts, cuts: [{ ...first, caption: "at last" }, second] }))
          .type(textbox("Name tag of picture 1"), "")
          .emitted(changed({ ...cuts, cuts: [{ image: first.image, marks: first.marks }, second] }))
          .change(HtmlLocator.role("combobox", { name: "File of picture 2" }), "shots/release.png")
          .emitted(
            changed({
              ...cuts,
              cuts: [first, { image: "shots/release.png", on: "runs", caption: "it works" }],
            }),
          );
      }),
    );

    it.effect("adds a picture and removes one", () =>
      Effect.gen(function* () {
        const s = yield* scene(propsFor(cuts));
        s.expect(Locator.text("Has marks. Ask the agent to move them."))
          .toExist()
          .click(button("Add a picture"))
          .emitted(changed({ ...cuts, cuts: [first, second, { image: "shots/release.png" }] }))
          .click(button("Remove picture 1"))
          .emitted(changed({ ...cuts, cuts: [{ video: second.video, caption: second.caption }] }));
      }),
    );
  });

  describe("given a diagram of another kind", () => {
    it.effect("names its kind and asks for a step's new sentence", () =>
      Effect.gen(function* () {
        const s = yield* scene(propsFor(diagram));
        s.expect(Locator.text("Scene 5 · Diagram"))
          .toExist()
          .expect(Locator.text("A sequence diagram. Ask the agent to change what it draws."))
          .toExist()
          .type(HtmlLocator.role("textbox", { name: "Sentence 1" }), "New words.")
          .emitted(changed({ ...diagram, steps: [{ ...diagram.steps[0]!, say: "New words." }] }));
      }),
    );
  });

  describe("given a code scene", () => {
    it.effect("asks for the new sentence, code and language", () =>
      Effect.gen(function* () {
        const s = yield* scene(propsFor(code));
        s.type(field("say"), "New words.")
          .emitted(changed({ ...code, say: "New words." }))
          .type(field("code"), "const a = 1")
          .emitted(changed({ ...code, code: "const a = 1" }))
          .change(HtmlLocator.role("combobox", { name: "Language" }), "vue")
          .emitted(changed({ ...code, lang: "vue" }))
          // The transition from the scene before it, which a hard cut leaves out again.
          .change(HtmlLocator.role("combobox", { name: /Comes in with/ }), "push")
          .emitted(changed({ ...code, into: "push" }));
      }),
    );

    it.effect("toggles a line kept bright", () =>
      Effect.gen(function* () {
        const s = yield* scene(propsFor(code));
        const { focus: _focus, ...unfocused } = code;
        s.expect(button("Line 1"))
          .toHaveAttribute("aria-pressed", "true")
          .click(button("Line 3"))
          .emitted(changed({ ...code, focus: [1, 3] }))
          .click(button("Line 1"))
          .emitted(changed(unfocused));
      }),
    );

    it.effect("changes the verdict and its words, and drops it for none", () =>
      Effect.gen(function* () {
        const s = yield* scene(propsFor(code));
        const { verdict: _verdict, ...plain } = code;
        s.click(button("✕ bad"))
          .emitted(changed({ ...code, verdict: { ok: false, text: "an agent can call this" } }))
          .type(field("verdict.text"), "nope")
          .emitted(changed({ ...code, verdict: { ok: true, text: "nope" } }))
          .click(button("none"))
          .emitted(changed(plain));
      }),
    );
  });

  describe("given a screenshot scene", () => {
    it.effect("picks another screenshot and edits or clears the label", () =>
      Effect.gen(function* () {
        const s = yield* scene(propsFor(shot, { shots: ["release.png", "docs.png"] }));
        const { label: _label, ...unlabelled } = shot;
        s.expectMount(TrackPicker())
          .change(HtmlLocator.role("combobox", { name: "Screenshot" }), "shots/docs.png")
          .emitted(changed({ ...shot, image: "shots/docs.png" }))
          .type(field("label"), "new")
          .emitted(changed({ ...shot, label: "new" }))
          .type(field("label"), "")
          .emitted(changed(unlabelled));
      }),
    );

    it.effect("draws a zoom by dragging, and gives it to the scene when the drag ends", () =>
      Effect.gen(function* () {
        const s = yield* scene(propsFor(shot));
        s.expectMount(TrackPicker())
          .mounted(TrackPicker, { _tag: "Pressed", x: 0.2, y: 0.1 })
          .mounted(TrackPicker, { _tag: "Dragged", x: 0.6, y: 0.5 })
          .expect(Locator.attr("class", "region"))
          .toHaveAttribute("style", "left:20%;top:10%;width:40%;height:40%")
          .mounted(TrackPicker, { _tag: "Released" })
          .emitted(changed({ ...shot, focus: { x: 0.2, y: 0.1, w: 0.4, h: 0.4 } }));
      }),
    );

    it.effect("ignores a click on the image that draws no region", () =>
      Effect.gen(function* () {
        const s = yield* scene(propsFor(shot));
        s.expectMount(TrackPicker())
          .mounted(TrackPicker, { _tag: "Pressed", x: 0.2, y: 0.1 })
          .mounted(TrackPicker, { _tag: "Released" })
          .check(({ emitted }) => {
            if (emitted.length !== 0) throw new Error("a click emitted a change");
          });
      }),
    );

    it.effect("removes the zoom", () =>
      Effect.gen(function* () {
        const s = yield* scene(propsFor(shot));
        const { focus: _focus, ...plain } = shot;
        s.expectMount(TrackPicker()).click(button("Remove the zoom")).emitted(changed(plain));
      }),
    );

    it.effect("hands a dropped file to the owner, or says why it was refused", () =>
      Effect.gen(function* () {
        const s = yield* scene(propsFor(shot));
        const png = new File(["x"], "a.png", { type: "image/png" });
        s.expectMount(TrackPicker())
          .childEmit(FileDrop, "shot", FileDropEvents.Chose({ file: png }))
          .emitted(SceneFormEvents.RequestedUpload({ file: png }))
          .childEmit(FileDrop, "shot", FileDropEvents.Rejected({ reason: "Too big" }))
          .emitted(SceneFormEvents.RejectedFile({ reason: "Too big" }));
      }),
    );
  });

  describe("given a recording scene", () => {
    it.effect("selects a focus region without changing the source recording", () =>
      Effect.gen(function* () {
        const s = yield* scene(propsFor(clip));
        s.expectMount(ShowClipFrame({ from: 0 }))
          .expectMount(TrackPicker())
          .mounted(TrackPicker, { _tag: "Pressed", x: 0.2, y: 0.1 })
          .mounted(TrackPicker, { _tag: "Dragged", x: 0.6, y: 0.5 })
          .mounted(TrackPicker, { _tag: "Released" })
          .emitted(changed({ ...clip, focus: { x: 0.2, y: 0.1, w: 0.4, h: 0.4 } }));
      }),
    );
    it.effect("trims the start, and shows where it starts once the recording is loaded", () =>
      Effect.gen(function* () {
        const s = yield* scene(propsFor(clip));
        const trimmer = HtmlLocator.role("slider", { name: "Where the recording starts" });
        s.expectMount(TrackPicker())
          .expectMount(ShowClipFrame({ from: 0 }))
          .mounted(ShowClipFrame, 12)
          .expect(trimmer)
          .toHaveAttribute("max", "11.5")
          .type(trimmer, "2.5")
          .emitted(changed({ ...clip, from: 2.5 }))
          .props(propsFor({ ...clip, from: 2.5 }))
          .expectMount(ShowClipFrame({ from: 2.5 }))
          .expect(Locator.text("2.5 s of 12.0 s"))
          .toExist()
          .type(trimmer, "0")
          .emitted(changed(clip));
      }),
    );

    it.effect("keeps its own sound when asked", () =>
      Effect.gen(function* () {
        const s = yield* scene(propsFor(clip));
        s.expectMount(TrackPicker())
          .expectMount(ShowClipFrame({ from: 0 }))
          .click(HtmlLocator.role("checkbox"))
          .emitted(changed({ ...clip, sound: true }));
      }),
    );

    it.effect("opens the camera, and filmed footage keeps its sound and goes up", () =>
      Effect.gen(function* () {
        const s = yield* scene(propsFor({ ...clip, from: 3 }));
        const take = new File(["x"], "take.webm", { type: "video/webm" });
        s.expectMount(TrackPicker())
          .expectMount(ShowClipFrame({ from: 3 }))
          .click(button("Film yourself for this scene"))
          .expect(button("Close the camera"))
          .toExist()
          .childEmit(Camera, CameraEvents.Filmed({ file: take }))
          .emitted(
            changed({ ...clip, sound: true }),
            SceneFormEvents.RequestedUpload({ file: take }),
          )
          .expect(button("Film yourself for this scene"))
          .toExist();
      }),
    );
  });

  describe("given a statement or a keyword", () => {
    it.effect("edits the claim and the small line above, which goes when emptied", () =>
      Effect.gen(function* () {
        const s = yield* scene(propsFor(statement));
        const { kicker: _kicker, ...plain } = statement;
        s.type(field("text"), "Just show it.")
          .emitted(changed({ ...statement, text: "Just show it." }))
          .type(field("kicker"), "")
          .emitted(changed(plain));
      }),
    );

    it.effect("edits the keyword and counts its characters", () =>
      Effect.gen(function* () {
        const s = yield* scene(propsFor(keyword));
        s.expect(Locator.text("12 / 22"))
          .toExist()
          .type(field("text"), "defineModel")
          .emitted(changed({ ...keyword, text: "defineModel" }))
          .type(field("kicker"), "Tip 1")
          .emitted(changed({ ...keyword, kicker: "Tip 1" }));
      }),
    );
  });

  describe("given a blocks scene", () => {
    it.effect("shows no sentence of its own and passes the blocks form's scene on", () =>
      Effect.gen(function* () {
        const s = yield* scene(propsFor(blocks));
        const next = { ...blocks, layout: "split" };
        s.expect(field("say"))
          .toBeAbsent()
          .childEmit(BlocksForm, BlocksFormEvents.RequestedChange({ scene: next }))
          .emitted(changed(next));
      }),
    );
  });

  describe("given a diagram", () => {
    const [page, agent] = sketch.rows[0]!;

    it.effect("edits a node's text, small line, box and accent", () =>
      Effect.gen(function* () {
        const s = yield* scene(propsFor(sketch));
        const withNode = (node: object) => ({ ...sketch, rows: [[node, agent]] });
        s.type(field("node:page:text"), "Shop")
          .emitted(changed(withNode({ ...page, text: "Shop" })))
          .type(field("node:page:sub"), "the page")
          .emitted(changed(withNode({ ...page, sub: "the page" })))
          .click(nth(HtmlLocator.role("checkbox", { name: "box" }), 0))
          .emitted(changed(withNode({ ...page, box: true })));
      }),
    );

    it.effect("renames a node where it is used", () =>
      Effect.gen(function* () {
        const s = yield* scene(propsFor(sketch));
        s.change(nth(HtmlLocator.role("textbox", { name: "Node id" }), 0), "shop").emitted(
          changed({
            ...sketch,
            rows: [[{ ...page, id: "shop" }, agent]],
            lines: [{ from: "shop", to: "agent", arrow: true, label: "tools" }],
            steps: [
              { show: ["shop"], say: "The page knows what it can do." },
              { show: ["shop-agent", "agent"], say: "It hands that to the agent as tools." },
            ],
          }),
        );
      }),
    );

    it.effect("adds and removes nodes and rows", () =>
      Effect.gen(function* () {
        const s = yield* scene(propsFor(sketch));
        const lastStep = { show: ["page-agent", "agent", "n3"], say: sketch.steps[1]!.say };
        s.click(button("+ node"))
          .emitted(
            changed({
              ...sketch,
              rows: [[page, agent, { id: "n3", text: "New" }]],
              steps: [sketch.steps[0]!, lastStep],
            }),
          )
          .click(button("+ row"))
          .emitted(
            changed({
              ...sketch,
              rows: [[page, agent], [{ id: "n3", text: "New" }]],
              steps: [sketch.steps[0]!, lastStep],
            }),
          )
          .click(nth(button("Remove node"), 0))
          .emitted(
            changed({
              ...sketch,
              rows: [[agent]],
              lines: [],
              steps: [
                { show: [], say: sketch.steps[0]!.say },
                { show: ["agent"], say: sketch.steps[1]!.say },
              ],
            }),
          );
      }),
    );

    it.effect("edits a line's ends, label and arrow, and removes it", () =>
      Effect.gen(function* () {
        const s = yield* scene(propsFor(sketch));
        const line = sketch.lines[0]!;
        s.change(HtmlLocator.role("combobox", { name: "To" }), "page")
          .emitted(
            changed({
              ...sketch,
              lines: [{ ...line, to: "page" }],
              steps: [
                sketch.steps[0]!,
                { show: ["page-page", "agent"], say: sketch.steps[1]!.say },
              ],
            }),
          )
          .type(field("line:page-agent:label"), "")
          .emitted(changed({ ...sketch, lines: [{ from: "page", to: "agent", arrow: true }] }))
          .click(HtmlLocator.role("checkbox", { name: "arrow" }))
          .emitted(changed({ ...sketch, lines: [{ ...line, arrow: false }] }))
          .click(button("Remove line"))
          .emitted(
            changed({
              ...sketch,
              lines: [],
              steps: [sketch.steps[0]!, { show: ["agent"], say: sketch.steps[1]!.say }],
            }),
          );
      }),
    );

    it.effect("edits what a step says and draws, and adds and removes steps", () =>
      Effect.gen(function* () {
        const s = yield* scene(propsFor(sketch));
        const [first, second] = sketch.steps;
        s.type(HtmlLocator.role("textbox", { name: "Sentence 1" }), "Hello.")
          .emitted(changed({ ...sketch, steps: [{ ...first!, say: "Hello." }, second!] }))
          .click(nth(button("Agent"), 0))
          .emitted(
            changed({
              ...sketch,
              steps: [
                { ...first!, show: ["page", "agent"] },
                { ...second!, show: ["page-agent"] },
              ],
            }),
          )
          .click(button("+ sentence"))
          .emitted(
            changed({
              ...sketch,
              steps: [first!, second!, { show: [], say: "Say what appears now." }],
            }),
          )
          .click(nth(button("Remove sentence"), 1))
          .emitted(
            changed({ ...sketch, steps: [{ ...first!, show: ["page", "page-agent", "agent"] }] }),
          );
      }),
    );
  });

  it.effect("brings a picked field into view", () =>
    Effect.gen(function* () {
      const picked = { scene: 4, edit: "code", line: 2 };
      const s = yield* scene(propsFor(code, { picked }));
      s.expectMount(PickField(picked));
    }),
  );
});
