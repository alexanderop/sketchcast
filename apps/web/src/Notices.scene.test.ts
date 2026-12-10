import { HtmlCommand } from "@effect/ui/html";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { ShownNotice } from "./domain/Editor.ts";
import { Notices, NoticesEvents } from "./Notices.ts";

const done: ShownNotice = { id: 1, notice: { tone: "done", title: "Voice ready", inTab: true } };
const failed: ShownNotice = {
  id: 2,
  notice: { tone: "failed", title: "Render failed", description: "Chrome crashed", inTab: false },
};
const rendered: ShownNotice = {
  id: 4,
  notice: { tone: "done", title: "Rendered", action: "ShowRender", inTab: false },
};

const region = HtmlLocator.role("region", { name: "Notifications (F8)" });

describe("Notices", () => {
  it.effect("shows each note with its title and details, newest on top", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Notices, { notices: [failed, done] });
      s.expect(HtmlLocator.role("status"))
        .toHaveText("Voice ready")
        .expect(HtmlLocator.role("alert"))
        .toHaveText("Render failedChrome crashed")
        .expect(Locator.tag("ol"))
        .toHaveText("Voice readyRender failedChrome crashed")
        .expect(HtmlLocator.role("button", { name: "Show" }))
        .toBeAbsent();
    }),
  );

  it.effect("closes a note from its button", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Notices, { notices: [failed] });
      s.expect(HtmlLocator.role("button", { name: "Close" }))
        .toBeAbsent()
        .click(HtmlLocator.role("button", { name: "Close note" }))
        .emitted(NoticesEvents.Dismissed({ id: 2 }));
    }),
  );

  it.effect("opens the render from its note", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Notices, { notices: [rendered] });
      s.click(HtmlLocator.role("button", { name: "Show" })).emitted(
        NoticesEvents.RequestedShowRender(),
        NoticesEvents.Dismissed({ id: 4 }),
      );
    }),
  );

  it.effect("closes the notes on Escape only while the focus is on them", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Notices, { notices: [done, failed] });
      s.fireDocument("keydown", { key: "Escape" })
        .expectIgnored()
        .keydown(region, "Escape")
        .expectDefaultPrevented()
        .emitted(NoticesEvents.Dismissed({ id: 1 }), NoticesEvents.Dismissed({ id: 2 }));
    }),
  );

  it.effect("takes the focus on F8", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Notices, { notices: [failed] });
      s.fireDocument("keydown", { key: "F8" })
        .expectDefaultPrevented()
        .resolve(HtmlCommand.Focus, { found: true });
    }),
  );

  it.effect("lets the pointer through while empty", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Notices, { notices: [] });
      s.expect(region).toHaveAttribute("class", "empty");
    }),
  );
});
