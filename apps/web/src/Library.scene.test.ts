import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { videos } from "./Library.cases.ts";
import { Library, LibraryEvents } from "./Library.ts";

const props = { videos, loading: false, unreachable: false, lastVideo: "riemann" };
const button = (name: string | RegExp) => HtmlLocator.role("button", { name });
const cards = Locator.inside(
  HtmlLocator.role("list", { name: "Videos" }),
  HtmlLocator.role("listitem"),
);

describe("Library", () => {
  it.effect("shows a card per video with its next step, and the one to continue with", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Library, props);
      s.expect(cards)
        .toHaveCount(5)
        .expect(button("17 million lines of Lean, Record 0/8"))
        .toExist()
        .expect(button("Vapor mode in Vue 3.6, 2 problems"))
        .toExist()
        .expect(button("Continue with 17 million lines of Lean"))
        .toExist()
        .expect(Locator.text("Next: Record 0/8"))
        .toExist();
    }),
  );

  it.effect("asks to open a video, from its card or from the one to continue with", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Library, props);
      s.click(button("The Elm architecture in Vue, Rendered"))
        .emitted(LibraryEvents.Picked({ name: "elm" }))
        .click(button("Continue with 17 million lines of Lean"))
        .emitted(LibraryEvents.Picked({ name: "riemann" }))
        .click(button("+ New video"))
        .emitted(LibraryEvents.RequestedNew());
    }),
  );

  it.effect("filters by what there is to do, and counts each filter", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Library, props);
      s.expect(button("To record, 2 videos"))
        .toHaveAttribute("aria-pressed", "false")
        .click(button("To record, 2 videos"))
        .expect(cards)
        .toHaveCount(2)
        .expect(button("To record, 2 videos"))
        .toHaveAttribute("aria-pressed", "true")
        // The one to continue with belongs to the whole list, not to a filter.
        .expect(button(/^Continue with/))
        .toBeAbsent();
    }),
  );

  it.effect("searches by title, and says when nothing matches", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Library, props);
      s.type(HtmlLocator.role("searchbox", { name: "Search videos" }), "vue")
        .expect(cards)
        .toHaveCount(2)
        .type(HtmlLocator.role("searchbox", { name: "Search videos" }), "nothing like this")
        .expect(Locator.text("No video matches."))
        .toExist();
    }),
  );

  it.effect("says so when there is no video, while loading, and when the server is away", () =>
    Effect.gen(function* () {
      const empty = yield* HtmlScene.make(Library, { ...props, videos: [], lastVideo: null });
      empty.expect(Locator.text("No video yet. Start one with + New video.")).toExist();
      const loading = yield* HtmlScene.make(Library, { ...props, videos: [], loading: true });
      loading.expect(Locator.text("Loading the videos…")).toExist();
      const away = yield* HtmlScene.make(Library, { ...props, videos: [], unreachable: true });
      away.expect(HtmlLocator.role("alert")).toHaveText("The server is not answering.");
    }),
  );
});
