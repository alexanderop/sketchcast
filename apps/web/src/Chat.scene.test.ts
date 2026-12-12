import { Component } from "@effect/ui";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  ChatEvents,
  ChatMessage,
  ChatNoDeps,
  FitPrompt,
  FollowLog,
  ReloadVideo,
  RunAgent,
  SaveConversation,
  type ChatProps,
} from "./Chat.ts";
import { Preference, writePreference } from "./services/Preferences.ts";

const props: ChatProps = {
  name: "vapor",
  canUndo: false,
  busy: false,
  initialModel: "opus",
  initialLevel: "edit",
};

const prompt = HtmlLocator.role("textbox", { name: "Ask Claude" });
const model = HtmlLocator.role("combobox", { name: "Model" });
const level = HtmlLocator.role("combobox", { name: "What a run may do" });

// The panel's two mounts, acknowledged as the view first renders them.
const scene = (given: ChatProps = props) =>
  Effect.map(HtmlScene.make(ChatNoDeps, given), (s) =>
    s.expectMount(FollowLog({ submitted: false, jumps: 0 })).expectMount(FitPrompt({ value: "" })),
  );

describe("the prompt", () => {
  it.effect("asks for a change while it is empty", () =>
    Effect.gen(function* () {
      const s = yield* scene();
      s.expect(prompt)
        .toHaveAttribute("placeholder", "Ask for a change to the video…")
        .type(prompt, "a")
        .expect(prompt)
        .toHaveValue("a")
        .type(prompt, "")
        .expect(prompt)
        .toHaveValue("")
        .expect(prompt)
        .toHaveAttribute("placeholder", "Ask for a change to the video…");
    }),
  );

  it.effect("sends on Enter, and Shift+Enter starts a new line", () =>
    Effect.gen(function* () {
      const s = yield* scene();
      s.type(prompt, "Shorter, please")
        .expect(prompt)
        .toHaveValue("Shorter, please")
        .keydown(prompt, "Enter", { shift: true })
        .expectIgnored()
        .expectDefaultPrevented(false)
        .keydown(prompt, "Enter")
        .expectDefaultPrevented()
        .emitted(ChatEvents.Started())
        .expectExact(
          RunAgent.make({
            name: "vapor",
            prompt: "Shorter, please",
            session: null,
            agentModel: "opus",
            level: "edit",
          }),
        )
        .expect(prompt)
        .toHaveValue("")
        .expect(Locator.text("Shorter, please"))
        .toExist()
        .expect(Locator.text("Thinking…"))
        .toExist()
        .expect(HtmlLocator.role("button", { name: "Send" }))
        .toBeAbsent()
        .click(HtmlLocator.role("button", { name: "Stop" }));
      assert.deepStrictEqual(
        s.current.interrupted.map((command) => command.name),
        ["chat/RunAgent"],
      );
      s.resolve(ReloadVideo, ChatMessage.FailedReloadVideo())
        .emitted(ChatEvents.Settled())
        .resolve(SaveConversation, Component.noop);
    }),
  );

  it.effect("fills in a suggestion, and sends it with the button", () =>
    Effect.gen(function* () {
      const s = yield* scene();
      const suggestion = "Rewrite the last part in simpler words.";
      s.click(HtmlLocator.role("button", { name: suggestion }))
        .expect(prompt)
        .toHaveValue(suggestion)
        .submit(prompt)
        .emitted(ChatEvents.Started())
        .expectHas(RunAgent)
        .end(RunAgent);
    }),
  );

  it.effect("waits while a slow job runs", () =>
    Effect.gen(function* () {
      const s = yield* scene({ ...props, busy: true, canUndo: true });
      s.expect(prompt)
        .toBeDisabled()
        .expect(HtmlLocator.role("button", { name: "Send" }))
        .toBeDisabled()
        .expect(HtmlLocator.role("button", { name: "Undo last change" }))
        .toBeDisabled()
        .expect(HtmlLocator.role("button", { name: "New chat" }))
        .toBeDisabled();
    }),
  );
});

describe("the selects", () => {
  it.effect("show the seeds and remember what is picked", () =>
    Effect.gen(function* () {
      const s = yield* scene({ ...props, initialModel: "sonnet", initialLevel: "look" });
      s.expect(model)
        .toHaveValue("sonnet")
        .expect(level)
        .toHaveValue("look")
        .change(model, "opus")
        .resolve(writePreference(Preference.chatModel, "opus"), Component.noop)
        .expect(model)
        .toHaveValue("opus")
        .change(level, "spend")
        .resolve(writePreference(Preference.chatLevel("vapor"), "spend"), Component.noop)
        .expect(level)
        .toHaveValue("spend");
    }),
  );
});
