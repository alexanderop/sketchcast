import { Component } from "@effect/ui";
import { Tooltip, TooltipEvents } from "@effect/ui-kit";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { DraftVideo } from "./domain/Draft.ts";
import type { Program } from "./domain/State.ts";
import {
  BuildProgram,
  DriveFrames,
  MonitorEvents,
  MonitorMessage,
  MonitorNoDeps,
  type MonitorProps,
} from "./Monitor.ts";
import { FIT } from "./Monitor.logic.ts";
import { WritePreference } from "./services/Preferences.ts";
import { Roving } from "./ui/Roving.ts";

const video: DraftVideo = {
  title: "Fixture",
  parts: [{ name: "Part", scenes: [{ type: "statement", say: "One.", text: "Hello" }] }],
};
const program: Program = {
  html: "<p>picture</p>",
  total: 12,
  scenes: [{ start: 0, duration: 12, type: "statement" }],
  clips: [],
};
const props: MonitorProps = {
  name: "intro",
  video,
  time: 4,
  playing: false,
  selectedScene: 0,
  tall: false,
  voice: "",
};

const frames = (time: number, playing: boolean, total = 0, snap: "off" | "on" | "safe" = "on") =>
  DriveFrames({
    front: 0,
    version: 0,
    total,
    time,
    playing,
    picked: null,
    also: [],
    tool: "select",
    refused: NONE_REFUSED,
    nudged: NONE_NUDGED,
    view: FIT,
    record: null,
    snap,
    flash: null,
  });
// The drawing tools are one stop of Tab, with arrows of their own.
const TOOLS = Roving({ list: "tools" });
const NONE_REFUSED = { count: 0, places: [] };
const NONE_NUDGED = { count: 0, scene: -1, places: [], dx: 0, dy: 0 };
const button = (name: string) => HtmlLocator.role("button", { name });

describe("Monitor transport bar", () => {
  it.effect("asks the owner to play, step and jump", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(MonitorNoDeps, props);
      s.expectMount(TOOLS)
        .expectMount(frames(4, false))
        .resolve(BuildProgram, MonitorMessage.SucceededBuildProgram({ program }))
        .click(button("Play"))
        .emitted(MonitorEvents.RequestedToggle())
        .click(button("One frame back"))
        .emitted(MonitorEvents.RequestedStep({ frames: -1 }))
        .click(button("One frame forward"))
        .emitted(MonitorEvents.RequestedStep({ frames: 1 }))
        .click(button("Previous scene"))
        .emitted(MonitorEvents.RequestedJump({ by: -1 }))
        .click(button("Next scene"))
        .emitted(MonitorEvents.RequestedJump({ by: 1 }));
    }),
  );

  it.effect("shows the owner's playhead and playback, and the length once a version shows", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(MonitorNoDeps, props);
      s.expectMount(TOOLS)
        .expectMount(frames(4, false))
        .expect(Locator.text("00:04:00"))
        .toExist()
        .resolve(BuildProgram, MonitorMessage.SucceededBuildProgram({ program }))
        .mounted(DriveFrames, MonitorMessage.LoadedPage({ frame: 1 }))
        .emitted(MonitorEvents.Built({ program }))
        .expectMount(
          DriveFrames({
            front: 1,
            version: 1,
            total: 12,
            time: 4,
            playing: false,
            picked: null,
            also: [],
            tool: "select",
            refused: NONE_REFUSED,
            nudged: NONE_NUDGED,
            view: FIT,
            record: null,
            snap: "on",
            flash: null,
          }),
        )
        .expect(Locator.text("00:12:00"))
        .toExist()
        .props({ ...props, time: 5.5, playing: true })
        .expectMount(
          DriveFrames({
            front: 1,
            version: 1,
            total: 12,
            time: 5.5,
            playing: true,
            picked: null,
            also: [],
            tool: "select",
            refused: NONE_REFUSED,
            nudged: NONE_NUDGED,
            view: FIT,
            record: null,
            snap: "on",
            flash: null,
          }),
        )
        .expect(Locator.text("00:05:15"))
        .toExist()
        .expect(Locator.inside(button("Pause"), Locator.attr("data-icon", "pause")))
        .toExist();
    }),
  );

  it.effect("shows a tooltip with the keys above the button", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(MonitorNoDeps, props);
      s.expectMount(TOOLS)
        .expectMount(frames(4, false))
        .resolve(BuildProgram, MonitorMessage.SucceededBuildProgram({ program }))
        .childEmit(Tooltip, "next", TooltipEvents.RequestedOpen())
        .expect(Locator.text("Next scene"))
        .toExist()
        .childEmit(Tooltip, "next", TooltipEvents.RequestedClose());
    }),
  );

  it.effect("says when the newest draft cannot be drawn", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(MonitorNoDeps, props);
      s.expectMount(TOOLS)
        .expectMount(frames(4, false))
        .resolve(BuildProgram, MonitorMessage.FailedBuildProgram({ message: "line 3 is too long" }))
        .expect(Locator.text("cannot draw this yet"))
        .toHaveAttribute("title", "line 3 is too long");
    }),
  );
});

describe("Monitor keys on a canvas", () => {
  const board: DraftVideo = {
    title: "Fixture",
    parts: [
      {
        name: "Part",
        scenes: [
          {
            type: "canvas",
            items: [{ id: "box", is: "rect", x: 0.1, y: 0.2, w: 0.3, h: 0.3 }],
            steps: [{ say: "One." }],
          },
        ],
      },
    ],
  };
  const onBoard: MonitorProps = { ...props, video: board };
  const tool = (name: string) => button(name);
  const drive = (at: { tool?: string; picked?: { scene: number; edit: string }; zoom?: number }) =>
    DriveFrames({
      front: 0,
      version: 0,
      total: 0,
      time: 4,
      playing: false,
      picked: at.picked ?? null,
      also: [],
      tool: at.tool ?? "select",
      refused: NONE_REFUSED,
      nudged: NONE_NUDGED,
      view: at.zoom === undefined ? FIT : { zoom: at.zoom, x: 0.5, y: 0.5 },
      record: null,
      snap: "on",
      flash: null,
    });

  it.effect("shows each tool's number and picks it by that key", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(MonitorNoDeps, onBoard);
      s.expectMount(TOOLS)
        .expectMount(drive({}))
        .resolve(BuildProgram, MonitorMessage.SucceededBuildProgram({ program }))
        .expect(tool("Draw a box"))
        .toHaveAttribute("title", "Draw a box (2)")
        .fireDocument("keydown", { key: "2" })
        .expectDefaultPrevented()
        .expectMount(drive({ tool: "rect" }))
        .expect(tool("Draw a box"))
        .toHaveAttribute("aria-pressed", "true")
        .fireDocument("keydown", { key: "Escape" })
        .expectMount(drive({}))
        .expect(tool("Select and move"))
        .toHaveAttribute("aria-pressed", "true");
    }),
  );

  it.effect("leaves the arrows to a panel's edge that has the focus", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(MonitorNoDeps, {
        ...onBoard,
        picked: { scene: 0, edit: "item:box" },
      });
      const picked = drive({ picked: { scene: 0, edit: "item:box" } });
      s.expectMount(TOOLS)
        .expectMount(picked)
        .resolve(BuildProgram, MonitorMessage.SucceededBuildProgram({ program }))
        .mounted(picked, MonitorMessage.FocusedArrowKeys({ taken: true }))
        .fireDocument("keydown", { key: "ArrowRight" })
        .expectIgnored()
        .mounted(picked, MonitorMessage.FocusedArrowKeys({ taken: false }))
        .fireDocument("keydown", { key: "ArrowRight" })
        .expectDefaultPrevented();
      const [change] = s.current.emitted;
      if (change?._tag !== "RequestedChange") return assert.fail("expected a RequestedChange");
      s.emitted(change);
    }),
  );

  it.effect("pushes the selection with an arrow, and leaves the arrows alone without one", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(MonitorNoDeps, onBoard);
      s.expectMount(TOOLS)
        .expectMount(drive({}))
        .resolve(BuildProgram, MonitorMessage.SucceededBuildProgram({ program }))
        // Nothing selected: the arrow is the editor's, and steps a frame.
        .fireDocument("keydown", { key: "ArrowRight" })
        .expectIgnored()
        .props({ ...onBoard, picked: { scene: 0, edit: "item:box" } })
        .expectMount(drive({ picked: { scene: 0, edit: "item:box" } }))
        // Typed into a field, an arrow moves the cursor there.
        .fireDocument("keydown", { key: "ArrowRight", editable: true })
        .expectIgnored()
        .fireDocument("keydown", { key: "ArrowRight", shift: true })
        .expectDefaultPrevented();
      const [change] = s.current.emitted;
      if (change?._tag !== "RequestedChange") return assert.fail("expected a RequestedChange");
      assert.deepInclude(change.video.parts[0]?.scenes[0]?.items, {
        id: "box",
        is: "rect",
        x: 0.1052,
        y: 0.2,
        w: 0.3,
        h: 0.3,
      });
      s.emitted(change);
    }),
  );

  it.effect("shows the look of the selected item above the picture, and changes it there", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(MonitorNoDeps, onBoard);
      const picked = { scene: 0, edit: "item:box" };
      s.expectMount(TOOLS)
        .expectMount(drive({}))
        .resolve(BuildProgram, MonitorMessage.SucceededBuildProgram({ program }))
        .expect(HtmlLocator.role("group", { name: "Look of the selection" }))
        .toBeAbsent()
        .props({ ...onBoard, picked })
        .expectMount(drive({ picked }))
        .expect(button("Colour ink"))
        .toHaveAttribute("aria-pressed", "true")
        // The line sits in a popover that `Monitor.css` shows in the row of a wide monitor.
        .expect(HtmlLocator.role("button", { name: "The usual line", hidden: true }))
        .toHaveAttribute("aria-pressed", "true")
        .click(HtmlLocator.role("button", { name: "Bold line", hidden: true }));
      const [change] = s.current.emitted;
      if (change?._tag !== "RequestedChange") return assert.fail("expected a RequestedChange");
      assert.deepInclude(change.video.parts[0]?.scenes[0]?.items, {
        id: "box",
        is: "rect",
        x: 0.1,
        y: 0.2,
        w: 0.3,
        h: 0.3,
        stroke: "bold",
      });
      s.emitted(change);
    }),
  );

  it.effect("zooms with the buttons and keys under the picture, and fits it again", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(MonitorNoDeps, onBoard);
      const zoomed = (zoom: number) => drive({ zoom });
      s.expectMount(TOOLS)
        .expectMount(drive({}))
        .resolve(BuildProgram, MonitorMessage.SucceededBuildProgram({ program }))
        .expect(Locator.text("100%"))
        .toExist()
        .click(button("Zoom in"))
        .expectMount(zoomed(1.25))
        .expect(Locator.text("125%"))
        .toExist()
        // The command key and = zoom in too, also with nothing selected.
        .fireDocument("keydown", { key: "=", meta: true })
        .expectDefaultPrevented()
        .expectMount(zoomed(1.5))
        .click(button("Fit the picture"))
        .expectMount(drive({}))
        .expect(Locator.text("100%"))
        .toExist();
    }),
  );

  it.effect("brings the selected item to the front with the command key and Shift and ]", () =>
    Effect.gen(function* () {
      const twoItems: DraftVideo = {
        ...board,
        parts: [
          {
            name: "Part",
            scenes: [
              {
                type: "canvas",
                items: [
                  { id: "box", is: "rect", x: 0.1, y: 0.2, w: 0.3, h: 0.3 },
                  { id: "dot", is: "ellipse", x: 0.6, y: 0.2, w: 0.1, h: 0.1 },
                ],
                steps: [{ say: "One." }],
              },
            ],
          },
        ],
      };
      const picked = { scene: 0, edit: "item:box" };
      const s = yield* HtmlScene.make(MonitorNoDeps, { ...onBoard, video: twoItems, picked });
      s.expectMount(TOOLS)
        .expectMount(drive({ picked }))
        .resolve(BuildProgram, MonitorMessage.SucceededBuildProgram({ program }))
        .fireDocument("keydown", { key: "}", meta: true, shift: true })
        .expectDefaultPrevented();
      const [change] = s.current.emitted;
      if (change?._tag !== "RequestedChange") return assert.fail("expected a RequestedChange");
      assert.deepStrictEqual(
        (change.video.parts[0]!.scenes[0]!.items as ReadonlyArray<{ id: string }>).map(
          (item) => item.id,
        ),
        ["dot", "box"],
      );
      s.emitted(change);
    }),
  );
});

describe("Monitor guides", () => {
  const guides = button("Show the safe areas");

  it.effect("draws the safe boxes over the wide picture, without a Short's zones", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(MonitorNoDeps, props);
      s.expectMount(TOOLS)
        .expectMount(frames(4, false))
        .resolve(BuildProgram, MonitorMessage.SucceededBuildProgram({ program }))
        .expect(Locator.text("Title"))
        .toBeAbsent()
        .click(guides)
        .resolve(WritePreference, Component.noop)
        .expect(button("Show the grid too"))
        .toExist()
        .expect(Locator.text("Title"))
        .toBeAbsent();
    }),
  );

  it.effect("marks where a Short puts its title and captions", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(MonitorNoDeps, {
        ...props,
        tall: true,
        initialGuides: "safe",
      });
      s.expectMount(TOOLS)
        .expectMount(frames(4, false, 0, "safe"))
        .resolve(BuildProgram, MonitorMessage.SucceededBuildProgram({ program }))
        .expect(Locator.text("Title"))
        .toExist()
        .expect(Locator.text("Captions"))
        .toExist()
        .click(button("Show the grid too"))
        .resolve(WritePreference, Component.noop)
        .click(button("Hide the guides"))
        .resolve(WritePreference, Component.noop)
        .expect(Locator.text("Captions"))
        .toBeAbsent();
    }),
  );
});
