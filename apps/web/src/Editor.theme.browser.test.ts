import { Component, Router } from "@effect/ui";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../test/render.ts";
import { props, stateOf, programOf } from "./Editor.fixtures.ts";
import { Media } from "./Editor.media.ts";
import { EditorNoDeps, editorCommands } from "./Editor.ts";
import { AppRoute } from "./routes.ts";
import { EditorClient } from "./services/EditorClient.ts";
import { Preferences } from "./services/Preferences.ts";

const EditorTest = EditorNoDeps.pipe(Component.provide(editorCommands));

it("keeps a long script in a dark, keyboard-scrollable pane", async () => {
  const state = stateOf("vapor", [Array.from({ length: 48 }, () => "none" as const)]);
  const layer = Layer.mergeAll(
    EditorClient.layerTest({
      listVideos: () => Effect.succeed(["vapor"]),
      getVideo: () => Effect.succeed(state),
      buildProgram: () => Effect.succeed(programOf(state)),
      scriptVersion: () => Effect.succeed({ version: state.version }),
      voicePeaks: () => Effect.succeed([]),
      watchView: () => Stream.never,
    }),
    Preferences.layerMemory(),
    Media.layerTest({ played: [], downloaded: [] }),
    Router.memory({ routes: AppRoute, url: "/v/vapor" }),
  );
  await page.viewport(1440, 900);
  await using _screen = await render(EditorTest, { props, layer });
  const script = page.getByRole("region", { name: "Script scenes" });
  await expect.element(script).toBeVisible();
  const pane = script.element();
  expect(pane.scrollHeight).toBeGreaterThan(pane.clientHeight);
  const style = getComputedStyle(pane);
  expect(style.colorScheme).toBe("dark");
  expect(style.scrollbarColor).toBe("rgb(108, 118, 134) rgb(16, 20, 26)");
  expect(style.scrollbarWidth).toBe("thin");
  expect(style.overflowY).toBe("auto");
  await page.getByRole("button", { name: "Inspector panel" }).click();
  const shape = page.getByRole("group", { name: "Shape of the picture" }).element();
  expect(shape.scrollWidth).toBeLessThanOrEqual(shape.clientWidth);
  const inspector = page.getByRole("tabpanel", { name: "Inspector" }).element();
  expect(getComputedStyle(inspector).scrollbarColor).toBe(style.scrollbarColor);
  (pane as HTMLElement).focus();
  const start = pane.scrollTop;
  await userEvent.keyboard("{PageDown}");
  await expect.poll(() => pane.scrollTop).toBeGreaterThan(start);
  await page.getByRole("tab", { name: "Media" }).click();
  await expect.element(page.getByRole("tabpanel", { name: "Media" })).toBeVisible();
});
