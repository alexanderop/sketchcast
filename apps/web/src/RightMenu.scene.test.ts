import { Menu, MenuEvents } from "@effect/ui-kit";
import { Html } from "@effect/ui/html";
import { Locator, Scene } from "@effect/ui/testing";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { SCENE_ACTIONS } from "./aiRequests.ts";
import { partMenu } from "./menus.logic.ts";
import {
  logicMenuDoOf,
  menuDoOf,
  RightMenu,
  RightMenuEvents,
  rightMenuOf,
  type RightMenuProps,
} from "./RightMenu.ts";

const menu = rightMenuOf(
  partMenu({ index: 1, name: "Intro", scenes: 2, parts: 3, playing: false, busy: false }),
);
// Without a submenu, so the scene has one Menu to stand in for.
const flat: RightMenuProps["menu"] = [
  [{ label: "2 · Intro", type: "label" }],
  [
    { label: "Rename", does: { _tag: "RenamePart", part: 1 } },
    { label: "Add a part after", does: { _tag: "AddPart", after: 1 } },
    { label: "Nothing to do" },
  ],
];
const props: RightMenuProps = { open: false, menu: flat };

// A consumer that marks one target and draws the menu.
const standIn = {
  elements: Html,
  view: (rightMenu: any, h: any) =>
    h.div(rightMenu.target(h.div, "part-1").children("Part one"), rightMenu.popup(h)),
};

const opened = (triggerId: string | null) =>
  MenuEvents.RequestedOpen({ reason: "trigger-press", triggerId });

describe("RightMenu", () => {
  it.effect("asks to open for the target that was right-clicked", () =>
    Effect.gen(function* () {
      const s = yield* Scene.make(RightMenu, props, standIn);
      const id = String(s.get(Locator.text("Part one")).attrs?.["id"]);
      expect(id).toMatch(/-target-part_19_1$/);
      s.childEmit(Menu, opened(id)).emitted(RightMenuEvents.RequestedOpen({ target: "part-1" }));
    }),
  );

  it.effect("ignores an open from no target, and asks to close", () =>
    Effect.gen(function* () {
      const s = yield* Scene.make(RightMenu, { ...props, open: true }, standIn);
      s.childEmit(Menu, opened(null))
        .childEmit(Menu, MenuEvents.RequestedClose({ reason: "escape-key" }))
        .emitted(RightMenuEvents.RequestedClose());
    }),
  );

  it.effect("reports what the picked item does", () =>
    Effect.gen(function* () {
      const s = yield* Scene.make(RightMenu, { ...props, open: true }, standIn);
      s.childEmit(Menu, MenuEvents.Picked({ value: "1.0" }))
        .emitted(RightMenuEvents.Chose({ does: { _tag: "RenamePart", part: 1 } }))
        .childEmit(Menu, MenuEvents.Picked({ value: "1.1" }))
        .emitted(RightMenuEvents.Chose({ does: { _tag: "AddPart", after: 1 } }))
        .childEmit(Menu, MenuEvents.Picked({ value: "1.2" }));
      expect(s.current.emitted).toEqual([]);
    }),
  );
});

describe("RightMenu conversions", () => {
  const action = SCENE_ACTIONS[0]!;

  it("names an Ask action by its label, and finds it again", () => {
    const does = menuDoOf({ _tag: "Ask", scene: 2, action });
    expect(does).toEqual({ _tag: "Ask", scene: 2, action: action.label });
    expect(logicMenuDoOf(does)).toEqual({ _tag: "Ask", scene: 2, action });
    expect(logicMenuDoOf({ _tag: "Ask", scene: 2, action: "Nothing like it" })).toBeUndefined();
    expect(logicMenuDoOf({ _tag: "CopyScene", scene: 1 })).toEqual({ _tag: "CopyScene", scene: 1 });
  });

  it("keeps a menu's groups, labels, keys and submenus", () => {
    expect(menu[0]).toEqual([{ label: "2 · Intro", type: "label" }]);
    expect(menu[2]?.[0]?.children?.[0]).toEqual({
      label: "Code",
      does: { _tag: "AddScene", part: 1, at: 2, kind: 0 },
    });
    expect(menu[3]?.[0]).toMatchObject({ destructive: true, disabled: false });
  });
});
