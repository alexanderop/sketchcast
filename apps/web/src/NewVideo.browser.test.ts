// The New video dialog as the editor shows it, in Chromium: focus, Tab and keys need a real browser.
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
import { AppRoute } from "./routes.ts";
import { EditorClient } from "./services/EditorClient.ts";
import { Preferences } from "./services/Preferences.ts";

const EditorTest = EditorNoDeps.pipe(Component.provide(editorCommands));

// An empty library: the editor opens no video, and nothing is created or asked.
const layer = Layer.mergeAll(
  EditorClient.layerTest({
    listVideos: () => Effect.succeed([]),
    scriptVersion: () => Effect.succeed({ version: stateOf("intro").version }),
    watchView: () => Stream.never,
  }),
  Preferences.layerMemory(),
  Media.layerTest({ played: [], downloaded: [] }),
  Router.memory({ routes: AppRoute, url: "/" }),
);

const dialog = page.getByRole("dialog", { name: "What is the video about?" });
const idea = page.getByRole("textbox", { name: "The idea" });
const opener = page.getByRole("button", { name: "+ New video", exact: true });

// Opens the dialog the way a person does: a click on "+ New video" in the header.
const openDialog = async () => {
  await opener.click();
  await expect.element(idea).toHaveFocus();
};

describe("NewVideo", () => {
  it("opens as a dialog named by its title, with the focus in the idea", async () => {
    await using _screen = await render(EditorTest, { props, layer });
    await openDialog();

    // The kit's <dialog> is an empty box at the corner, so `toBeVisible` is asked of its content.
    await expect.element(dialog).toBeInTheDocument();
    await expect.element(idea).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Brainstorm first" }))
      .toHaveClass(/solid/);
  });

  it("keeps Tab inside the dialog", async () => {
    await using _screen = await render(EditorTest, { props, layer });
    await openDialog();

    // More stops than the dialog has: the idea, the styles, the name and three buttons.
    for (let stop = 0; stop < 12; stop++) {
      await userEvent.keyboard("{Tab}");
      expect(dialog.element().contains(document.activeElement)).toBe(true);
    }
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
    expect(dialog.element().contains(document.activeElement)).toBe(true);
  });

  it("makes a new line on Enter in the idea, without sending it", async () => {
    await using screen = await render(EditorTest, { props, layer });
    await openDialog();

    await userEvent.keyboard("Vapor mode{Enter}more");

    await expect.element(idea).toHaveValue("Vapor mode\nmore");
    expect(screen.model()?.drafting).toMatchObject({
      creating: true,
      idea: "Vapor mode\nmore",
      stage: null,
    });
  });

  it("closes on Escape the way Cancel does, and the focus goes back to the button", async () => {
    await using screen = await render(EditorTest, { props, layer });
    await openDialog();

    await userEvent.keyboard("{Escape}");

    await expect.element(dialog).not.toBeInTheDocument();
    expect(screen.model()?.drafting.creating).toBe(false);
    await expect.element(opener).toHaveFocus();
  });
});
