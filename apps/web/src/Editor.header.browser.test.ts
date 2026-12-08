import { Component, Router } from "@effect/ui";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../test/render.ts";
import { props, stateOf } from "./Editor.fixtures.ts";
import { Media } from "./Editor.media.ts";
import { EditorNoDeps, editorCommands } from "./Editor.ts";
import type { VideoState } from "./domain/State.ts";
import type { Language } from "./i18n/texts.ts";
import { AppRoute } from "./routes.ts";
import { EditorClient } from "./services/EditorClient.ts";
import { Preferences } from "./services/Preferences.ts";

const WIDTH = 1600;
const fresh = stateOf("vapor");
const widestSteps = stateOf(
  "vapor",
  [
    ["recorded", "ai"],
    ["ai", "ai"],
  ],
  { rendered: 1, stale: true },
);

const EditorTest = EditorNoDeps.pipe(Component.provide(editorCommands));

const layerOf = (state: VideoState) =>
  Layer.mergeAll(
    EditorClient.layerTest({
      listVideos: () => Effect.succeed(["intro", "vapor"]),
      getVideo: () => Effect.succeed(state),
      buildProgram: () => Effect.never,
      saveScript: () => Effect.succeed({ problems: ["Scene 1: too many words"], state }),
      scriptVersion: () => Effect.succeed({ version: state.version }),
      voicePeaks: () => Effect.succeed([]),
      generateVoice: () => Effect.never,
      watchView: () => Stream.never,
    }),
    Preferences.layerMemory(),
    Media.layerTest({ played: [], downloaded: [] }),
    Router.memory({ routes: AppRoute, url: "/v/vapor" }),
  );

const editorIn = (language: Language, state: VideoState) => ({
  props: {
    ...props,
    initialPreferences: { ...props.initialPreferences, lastVideo: "vapor", language },
  },
  layer: layerOf(state),
});

const opened = async () => {
  await expect.element(page.getByRole("heading", { name: "Video vapor" })).toBeVisible();
  await document.fonts.ready;
};

const expectFits = (container: HTMLElement) => {
  const header = container.querySelector("header")!;
  const box = header.getBoundingClientRect();
  expect(header.scrollWidth, "the header overflows").toBeLessThanOrEqual(header.clientWidth);
  for (const each of header.querySelectorAll("button, select, .meta, .steps")) {
    const { left, right } = each.getBoundingClientRect();
    const name = each.getAttribute("aria-label") ?? each.textContent;
    expect(left, `${name} starts in the header`).toBeGreaterThanOrEqual(box.left);
    expect(right, `${name} ends in the header`).toBeLessThanOrEqual(box.right);
    expect(each.scrollWidth, `${name} is cut off`).toBeLessThanOrEqual(each.clientWidth);
  }
  for (const word of header.querySelectorAll(".word")) {
    expect(word.getBoundingClientRect().width, `${word.textContent} is hidden`).toBeGreaterThan(0);
  }
  const language = header.querySelector("select:has(option[value='de'])")!;
  expect(language.getBoundingClientRect().right).toBeLessThanOrEqual(WIDTH);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(WIDTH);
};

const NOT_SAVED = {
  en: "not saved: fix the marked fields",
  de: "nicht gespeichert: markierte Felder korrigieren",
};

describe.each<Language>(["de", "en"])("the header in %s at a 1600 px window", (language) => {
  it.each([
    ["a new video", fresh],
    ["a recording started and a stale render", widestSteps],
  ])("fits with the steps of %s", async (_, state) => {
    await page.viewport(WIDTH, 1000);
    await using screen = await render(EditorTest, editorIn(language, state));
    await opened();
    await expect.element(page.getByRole("list", { name: /^(Steps|Schritte)$/ })).toBeVisible();
    expectFits(screen.container);
  });

  it("fits while the longest saved status shows", async () => {
    await page.viewport(WIDTH, 1000);
    await using screen = await render(EditorTest, editorIn(language, fresh));
    await opened();
    await userEvent.fill(page.getByRole("textbox", { name: /^Claim/ }), "Changed");
    await expect.element(page.getByText(NOT_SAVED[language], { exact: true })).toBeVisible();
    expectFits(screen.container);
  });

  it("fits while the AI voice is made", async () => {
    await page.viewport(WIDTH, 1000);
    await using screen = await render(EditorTest, editorIn(language, fresh));
    await opened();
    await page.getByRole("button", { name: /^(AI voice|KI-Stimme),/ }).click();
    await expect.element(page.getByText(/ s$/)).toBeVisible();
    expectFits(screen.container);
  });
});

describe("the English header at a 1600 px window", () => {
  it.each([
    ["a new video", fresh],
    ["a recording started and a stale render", widestSteps],
  ])("stays on one row with the steps of %s", async (_, state) => {
    await page.viewport(WIDTH, 1000);
    await using screen = await render(EditorTest, editorIn("en", state));
    await opened();
    const header = screen.container.querySelector("header")!;
    const middle = (selector: string) => {
      const { top, height } = header.querySelector(selector)!.getBoundingClientRect();
      return top + height / 2;
    };
    expect(middle(".steps")).toBeCloseTo(middle(".brand"), 0);
    expect(middle("select:has(option[value='de'])")).toBeCloseTo(middle(".brand"), 0);
  });
});
