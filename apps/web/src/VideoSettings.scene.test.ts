import { Popover, PopoverEvents } from "@effect/ui-kit";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { videoOf } from "../test/fixtures.ts";
import { draftOf, type DraftVideo } from "./domain/Draft.ts";
import {
  VideoSettings,
  VideoSettingsEvents,
  VideoSettingsMessage,
  type VideoSettingsProps,
} from "./VideoSettings.ts";

const draft = draftOf(videoOf(2).state.video);
const settingsOf = (fields: Partial<VideoSettingsProps> = {}): VideoSettingsProps => ({
  draft,
  name: "fixture",
  shots: ["a.png"],
  blocked: false,
  thumbnail: "",
  short: "",
  open: true,
  ...fields,
});
const changed = (next: DraftVideo) => VideoSettingsEvents.RequestedChange({ draft: next });
const textbox = (name: string) => HtmlLocator.role("textbox", { name });
const button = (name: string) => HtmlLocator.role("button", { name });

describe("VideoSettings", () => {
  it.effect("asks its owner to open and close the panel", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(VideoSettings, settingsOf({ open: false }));
      s.expect(textbox("Title"))
        .toBeAbsent()
        .childEmit(
          Popover,
          PopoverEvents.RequestedOpen({ triggerId: null, reason: "trigger-press" }),
        )
        .emitted(VideoSettingsEvents.RequestedOpen())
        .props(settingsOf())
        .expect(textbox("Title"))
        .toHaveValue("Fixture")
        .childEmit(Popover, PopoverEvents.RequestedClose({ reason: "escape-key" }))
        .emitted(VideoSettingsEvents.RequestedClose());
    }),
  );

  it.effect("asks to close when the window loses focus, only while open", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(VideoSettings, settingsOf());
      assert.lengthOf(s.subscriptions, 1);
      s.subscription(s.subscriptions[0]!, VideoSettingsMessage.BlurredWindow()).emitted(
        VideoSettingsEvents.RequestedClose(),
      );
      s.props(settingsOf({ open: false }));
      assert.lengthOf(s.subscriptions, 0);
    }),
  );

  it.effect("sends a new draft for the title and the sound", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(VideoSettings, settingsOf());
      s.type(textbox("Title"), "Vapor")
        .emitted(changed({ ...draft, title: "Vapor" }))
        .click(HtmlLocator.role("checkbox", { name: /Sound effects/ }))
        .emitted(changed({ ...draft, sound: false }));
    }),
  );

  it.effect("sends the target length, shows it, and clears it", () =>
    Effect.gen(function* () {
      const target = HtmlLocator.role("spinbutton", { name: "Target length (seconds)" });
      const withTarget = { ...draft, targetSeconds: 90 };
      const s = yield* HtmlScene.make(VideoSettings, settingsOf());
      s.expect(target)
        .toHaveValue("")
        .type(target, "90")
        .emitted(changed(withTarget))
        .props(settingsOf({ draft: withTarget }))
        .expect(target)
        .toHaveValue("90")
        .type(target, "")
        .emitted(changed(draft));
    }),
  );

  it.effect(
    "sends the format, the camera and the captions, and hides the Short when there is none",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(VideoSettings, settingsOf());
        s.change(HtmlLocator.role("combobox", { name: /Made as/ }), { value: "short" })
          .emitted(changed({ ...draft, format: "short" }))
          .change(HtmlLocator.role("combobox", { name: /Camera/ }), { value: "full" })
          .emitted(changed({ ...draft, camera: { size: "full" } }))
          .click(HtmlLocator.role("checkbox", { name: /Captions in the Short/ }))
          .emitted(changed({ ...draft, captions: false }))
          .props(settingsOf({ draft: { ...draft, format: "full" } }))
          .expect(HtmlLocator.role("checkbox", { name: /Captions in the Short/ }))
          .toBeAbsent()
          .expect(HtmlLocator.role("combobox", { name: /Vertical Short/ }))
          .toBeAbsent();
      }),
  );

  it.effect("adds a word the AI voice says wrong, then lets it be changed and removed", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(VideoSettings, settingsOf());
      s.expect(button("add"))
        .toBeDisabled()
        .type(textbox("Word"), "WebMCP")
        .type(textbox("How to say it"), "web M C P")
        .click(button("add"))
        .emitted(changed({ ...draft, pronounce: { WebMCP: "web M C P" } }))
        .expect(textbox("Word"))
        .toHaveValue("");

      const withWord = { ...draft, pronounce: { WebMCP: "web M C P" } };
      s.props(settingsOf({ draft: withWord }))
        .change(textbox("How to say WebMCP"), { value: "web MCP" })
        .emitted(changed({ ...draft, pronounce: { WebMCP: "web MCP" } }))
        .click(button("Remove WebMCP"))
        .emitted(changed({ ...draft, pronounce: {} }));
    }),
  );

  it.effect("picks, sets the volume of and removes the music", () =>
    Effect.gen(function* () {
      const song = new File(["mp3"], "bed.mp3", { type: "audio/mpeg" });
      const music = { ...draft, music: { file: "music/bed.mp3" } };
      const s = yield* HtmlScene.make(VideoSettings, settingsOf());
      s.expect(Locator.text("none"))
        .toExist()
        .change(HtmlLocator.label("add"), { files: [song] })
        .emitted(VideoSettingsEvents.PickedMusic({ file: song }))
        .props(settingsOf({ draft: music }))
        .expect(Locator.text("14%"))
        .toExist()
        .type(HtmlLocator.role("slider"), "0.3")
        .emitted(changed({ ...draft, music: { file: "music/bed.mp3", volume: 0.3 } }))
        .click(button("remove"))
        .emitted(VideoSettingsEvents.RequestedRemoveMusic());
    }),
  );

  it.effect("starts the thumbnail from its words and drops it when they are emptied", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(VideoSettings, settingsOf());
      s.expect(textbox("Small line above optional"))
        .toBeDisabled()
        .type(textbox("Thumbnail words 0 / 5"), "Vapor is here")
        .emitted(changed({ ...draft, thumbnail: { text: "Vapor is here" } }));

      const withThumbnail = { ...draft, thumbnail: { text: "Vapor is here", kicker: "NEW" } };
      s.props(settingsOf({ draft: withThumbnail }))
        .type(textbox("Small line above optional"), "")
        .emitted(changed({ ...draft, thumbnail: { text: "Vapor is here" } }))
        .change(HtmlLocator.role("combobox", { name: /Picture next to the words/ }), {
          value: "shots/a.png",
        })
        .emitted(
          changed({
            ...draft,
            thumbnail: { text: "Vapor is here", kicker: "NEW", image: "shots/a.png" },
          }),
        )
        .type(textbox("Thumbnail words 3 / 5"), "")
        .emitted(changed(draft));
    }),
  );

  it.effect("asks for a thumbnail and for the Short of the chosen part", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(VideoSettings, settingsOf());
      s.click(button("Make thumbnail"))
        .emitted(VideoSettingsEvents.RequestedThumbnail())
        .click(button("Make Short"))
        .emitted(VideoSettingsEvents.RequestedShort({ part: 0 }))
        .change(HtmlLocator.role("combobox", { name: /Vertical Short/ }), { value: "1" })
        .click(button("Make Short"))
        .emitted(VideoSettingsEvents.RequestedShort({ part: 1 }));
    }),
  );

  it.effect("waits while nothing new can be made", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(VideoSettings, settingsOf({ blocked: true }));
      s.expect(button("Make thumbnail")).toBeDisabled().expect(button("Make Short")).toBeDisabled();
    }),
  );

  it.effect("links the made thumbnail and Short", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(
        VideoSettings,
        settingsOf({ thumbnail: "out/thumbnail.png", short: "out/fixture-short.mp4?v=2" }),
      );
      s.expect(HtmlLocator.role("img", { name: "The thumbnail" }))
        .toHaveAttribute("src", "/media/fixture/file/out/thumbnail.png")
        .expect(HtmlLocator.role("link", { name: "Download fixture-short.mp4" }))
        .toHaveAttributes({
          href: "/media/fixture/file/out/fixture-short.mp4?v=2",
          download: "fixture-short.mp4",
        });
    }),
  );
});
