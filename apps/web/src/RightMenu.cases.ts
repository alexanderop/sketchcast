// A small list that uses RightMenu as the outline does: two scenes and a part header. It is the
// workbench page (/__workbench/RightMenuDemo/<case>) and the consumer of the browser test.
import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Case } from "@effect/ui/testing";
import * as Schema from "effect/Schema";

import { MenuDo } from "./domain/Editor.ts";
import { partMenu, sceneMenu } from "./menus.logic.ts";
import { RightMenu, rightMenuOf } from "./RightMenu.ts";
import * as UI from "./ui/Controls.ts";

const scenes = [
  { type: "statement", text: "Scene 1", say: "First." },
  { type: "code", code: "const a = 1", say: "Second." },
];
const parts = [{ first: 0, scenes }];

const menuOf = (target: string) =>
  target === "part-0"
    ? partMenu({ index: 0, name: "Intro", scenes: 2, parts: 1, playing: false, busy: false })
    : sceneMenu({
        index: Number(target.slice("scene-".length)),
        scene: scenes[Number(target.slice("scene-".length))] ?? { type: "statement" },
        parts,
        notes: 0,
        busy: false,
        agentWorking: false,
      });

const RightMenuDemoMessage = UiSchema.TaggedEnum({
  RequestedOpenMenu: { target: Schema.String },
  RequestedCloseMenu: {},
  ChoseMenuItem: { does: MenuDo },
});

export const RightMenuDemo = Html.component({
  name: "RightMenuDemo",
  restore: false,
  model: Schema.Struct({
    open: Schema.Boolean,
    target: Schema.String,
    chose: Schema.Array(MenuDo),
  }),
  message: RightMenuDemoMessage,
}).make({
  init: () => ({ open: false, target: "scene-0", chose: [] }),
  update: {
    RequestedOpenMenu: ($, { target }) => $.evolve({ open: true, target }),
    RequestedCloseMenu: ($) => $.evolve({ open: false }),
    ChoseMenuItem: ($, { does }) => $.evolve({ chose: (chose) => [...chose, does] }),
  },
  view: (h, model) =>
    h.div.attr("data-c", "RightMenuDemo").children(
      RightMenu(h, {
        props: { open: model.open, menu: rightMenuOf(menuOf(model.target)) },
        onEmit: {
          RequestedOpen: ({ target }) => RightMenuDemoMessage.RequestedOpenMenu({ target }),
          RequestedClose: () => RightMenuDemoMessage.RequestedCloseMenu(),
          Chose: ({ does }) => RightMenuDemoMessage.ChoseMenuItem({ does }),
        },
        view: (rightMenu) =>
          h.div.style({ display: "grid", gap: "8px", padding: "16px", width: "320px" }).children(
            rightMenu
              .target(h.div.class("demo-part").style({ display: "contents" }), "part-0")
              .attr("tabindex", "-1")
              .children(
                h.header.children(
                  UI.Input(h)
                    .attrs({ value: "Intro", "aria-label": "Name of part 1" })
                    .on("contextmenu", () => undefined),
                  UI.Button(h, "ghost").children("Listen"),
                ),
              ),
            scenes.map((scene, index) =>
              rightMenu
                .target(h.div.key(String(index)).class("demo-scene"), `scene-${index}`)
                .attrs({ role: "button", "data-scene": String(index) })
                .style({ padding: "12px", border: "1px solid var(--line)", borderRadius: "10px" })
                .children(scene.say),
            ),
            h.output.children(model.chose.map((does) => does._tag).join(", ")),
            rightMenu.popup(h),
          ),
      }),
    ),
});

export const RightMenuDemoCases = Case.make(RightMenuDemo, {
  closed: {},
  scene: { messages: [RightMenuDemoMessage.RequestedOpenMenu({ target: "scene-1" })] },
  part: { messages: [RightMenuDemoMessage.RequestedOpenMenu({ target: "part-0" })] },
});
