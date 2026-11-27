import { Tooltip, TooltipEvents } from "@effect/ui-kit";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { describe, it } from "@effect/vitest";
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

const frames = (time: number, playing: boolean, total = 0) =>
  DriveFrames({ front: 0, version: 0, total, time, playing, picked: null });
const button = (name: string) => HtmlLocator.role("button", { name });

describe("Monitor transport bar", () => {
  it.effect("asks the owner to play, step and jump", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(MonitorNoDeps, props);
      s.expectMount(frames(4, false))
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
      s.expectMount(frames(4, false))
        .expect(Locator.text("00:04:00"))
        .toExist()
        .resolve(BuildProgram, MonitorMessage.SucceededBuildProgram({ program }))
        .mounted(DriveFrames, MonitorMessage.LoadedPage({ frame: 1 }))
        .emitted(MonitorEvents.Built({ program }))
        .expectMount(
          DriveFrames({ front: 1, version: 1, total: 12, time: 4, playing: false, picked: null }),
        )
        .expect(Locator.text("00:12:00"))
        .toExist()
        .props({ ...props, time: 5.5, playing: true })
        .expectMount(
          DriveFrames({ front: 1, version: 1, total: 12, time: 5.5, playing: true, picked: null }),
        )
        .expect(Locator.text("00:05:15"))
        .toExist()
        .expect(button("Pause"))
        .toHaveText("❚❚");
    }),
  );

  it.effect("shows a tooltip with the keys above the button", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(MonitorNoDeps, props);
      s.expectMount(frames(4, false))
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
      s.expectMount(frames(4, false))
        .resolve(BuildProgram, MonitorMessage.FailedBuildProgram({ message: "line 3 is too long" }))
        .expect(Locator.text("cannot draw this yet"))
        .toHaveAttribute("title", "line 3 is too long");
    }),
  );
});
