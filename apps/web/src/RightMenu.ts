// The right-click menu of a list (the outline, the timeline), on the kit's context `Menu`: right-click,
// long press, the Menu key and Shift+F10 open it. The consumer marks targets with a key, owns `open`
// and which target it is for, and passes that target's menu. Focus goes back where it was on close.

// Usage: RightMenu(h, { props: { open, menu: rightMenuOf(sceneMenu(input)) }, onEmit: {
// RequestedOpen: ({ target }) => Msg, RequestedClose: () => Msg, Chose: ({ does }) => Msg },
// view: (rightMenu) => h.div(rightMenu.target(h.div, "scene-3").children(row), rightMenu.popup(h)) })

// A target is a `div`: wrap a button or a header in one with `display: contents`. A field in a
// target keeps the browser's own menu with a handler of its own: `.on("contextmenu", () => undefined)`.
import { UiSchema, type View } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Menu, type MenuItem as KitMenuItem } from "@effect/ui-kit";
import * as Schema from "effect/Schema";

import { MenuDo } from "./domain/Editor.ts";
import { SCENE_ACTIONS } from "./aiRequests.ts";
import type { Menu as LogicMenu, MenuDo as LogicMenuDo, MenuItem } from "./menus.logic.ts";
import { Kbd } from "./ui/Kbd.ts";
import "./RightMenu.css";

const ItemFields = {
  label: Schema.String,
  // A heading of its group, not something to pick.
  type: Schema.optional(Schema.Literal("label")),
  kbds: Schema.optional(Schema.Array(Schema.String)),
  disabled: Schema.optional(Schema.Boolean),
  // Deletes something: drawn in red.
  destructive: Schema.optional(Schema.Boolean),
  // The way things are now: drawn with a tick.
  checked: Schema.optional(Schema.Boolean),
  // A colour to pick, drawn as a swatch: a group of swatches is one row.
  swatch: Schema.optional(Schema.String),
  does: Schema.optional(MenuDo),
};

// One entry of a menu, as `menus.logic.ts` builds it, with `Ask` carrying the action's label.
export const RightMenuItem = Schema.Struct({
  ...ItemFields,
  children: Schema.optional(Schema.Array(Schema.Struct(ItemFields))),
});
export type RightMenuItem = typeof RightMenuItem.Type;

// Groups of items, drawn with a line between them.
export const RightMenuGroups = Schema.Array(Schema.Array(RightMenuItem));
export type RightMenuGroups = typeof RightMenuGroups.Type;

// A menu choice as a message can carry it: `Ask` names its action by label.
export const menuDoOf = (does: LogicMenuDo): MenuDo =>
  does._tag === "Ask" ? { _tag: "Ask", scene: does.scene, action: does.action.label } : does;

// Back to the shape the menu helpers and the action list use; `undefined` for an unknown action.
export const logicMenuDoOf = (does: MenuDo): LogicMenuDo | undefined => {
  if (does._tag !== "Ask") return does;
  const action = SCENE_ACTIONS.find((each) => each.label === does.action);
  return action && { _tag: "Ask", scene: does.scene, action };
};

const itemOf = (item: MenuItem): RightMenuItem => ({
  label: item.label,
  ...(item.type === undefined ? {} : { type: item.type }),
  ...(item.kbds === undefined ? {} : { kbds: item.kbds }),
  ...(item.disabled === undefined ? {} : { disabled: item.disabled }),
  ...(item.destructive === undefined ? {} : { destructive: item.destructive }),
  ...(item.checked === undefined ? {} : { checked: item.checked }),
  ...(item.swatch === undefined ? {} : { swatch: item.swatch }),
  ...(item.does === undefined ? {} : { does: menuDoOf(item.does) }),
  ...(item.children === undefined ? {} : { children: item.children.map((child) => itemOf(child)) }),
});

// A menu from `menus.logic.ts` (`sceneMenu`, `partMenu`, `voiceMenu`) as RightMenu takes it.
export const rightMenuOf = (menu: LogicMenu): RightMenuGroups =>
  menu.map((group) => group.map(itemOf));

export const RightMenuProps = Schema.Struct({
  open: Schema.Boolean,
  // What the menu offers: the menu of the target the consumer last opened it for. Keep it while
  // the menu closes, so it does not empty before it is gone.
  menu: RightMenuGroups,
});
export type RightMenuProps = typeof RightMenuProps.Type;

const RightMenuMessage = UiSchema.TaggedEnum({
  RequestedOpenMenu: { triggerId: Schema.NullOr(Schema.String) },
  RequestedCloseMenu: {},
  PickedItem: { value: Schema.String },
});

export const RightMenuEvents = UiSchema.TaggedEnum({
  // A right-click, a long press or a key on the target `target`: the consumer selects it, opens
  // the menu and passes that target's menu.
  RequestedOpen: { target: Schema.String },
  RequestedClose: {},
  Chose: { does: MenuDo },
});
export type RightMenuEvents = typeof RightMenuEvents.Type;

// Every item has a value from where it is: "group.item", and "group.item.child" in a submenu.
const valueOf = (...at: ReadonlyArray<number>) => at.join(".");

const findItem = (menu: RightMenuGroups, value: string) => {
  const [group = -1, item = -1, child] = value.split(".").map(Number);
  const found = menu[group]?.[item];
  return child === undefined ? found : found?.children?.[child];
};

const kitItem = (item: Omit<RightMenuItem, "children">, value: string): KitMenuItem => ({
  value,
  label: item.label,
  ...(item.disabled === true ? { disabled: true } : {}),
});

const rootItems = (menu: RightMenuGroups): ReadonlyArray<KitMenuItem> =>
  menu.flatMap((group, g) =>
    group.flatMap((item, i) => (item.type === "label" ? [] : [kitItem(item, valueOf(g, i))])),
  );

// The id an element gets from `p.id("target", key)` ends with its escaped key; this undoes it.
const unescapeId = (value: string) =>
  value.replace(/_([0-9a-z]+)_/g, (_match, code: string) =>
    String.fromCodePoint(Number.parseInt(code, 36)),
  );
const targetOf = (triggerId: string | null) => {
  if (triggerId === null) return undefined;
  const at = triggerId.lastIndexOf("-target-");
  return at < 0 ? undefined : unescapeId(triggerId.slice(at + "-target-".length));
};

// The submenus are drawn in the consumer's view, so they cannot report to RightMenu as children.
// They send their picks to this owner, which RightMenu declares around the consumer's view.
const RightMenuProviderMessage = UiSchema.TaggedEnum({
  PickedSubmenuItem: { value: Schema.String },
});
const RightMenuProviderEvents = UiSchema.TaggedEnum({ Picked: { value: Schema.String } });

const RightMenuProvider = Html.component({
  name: "RightMenuProvider",
  model: Schema.Null,
  message: RightMenuProviderMessage,
  events: RightMenuProviderEvents,
  shares: { value: () => null, receives: ["PickedSubmenuItem"] },
  restore: false,
}).make({
  init: () => null,
  update: ($, { value }) => $.emit(RightMenuProviderEvents.Picked({ value })),
});

const RightSubmenuProps = Schema.Struct({
  // The value of the item in the parent menu that opens it.
  item: Schema.String,
  items: Schema.Array(Schema.Struct({ value: Schema.String, label: Schema.String })),
});

const RightSubmenuMessage = UiSchema.TaggedEnum({
  RequestedOpenSubmenu: {},
  RequestedCloseSubmenu: {},
  PickedSubmenuItem: { value: Schema.String },
});

// One submenu, such as the kinds of "Add a scene after". It owns whether it is open.
const RightSubmenu = Html.component({
  name: "RightSubmenu",
  props: RightSubmenuProps,
  model: Schema.Struct({ open: Schema.Boolean }),
  message: RightSubmenuMessage,
  restore: false,
}).make({
  init: () => ({ open: false }),
  update: {
    RequestedOpenSubmenu: ($) => $.evolve({ open: true }),
    RequestedCloseSubmenu: ($) => $.evolve({ open: false }),
    PickedSubmenuItem: ($, { value }) =>
      $.send(RightMenuProvider, RightMenuProviderMessage.PickedSubmenuItem({ value })),
  },
  parts: (p, model) =>
    p.child(Menu, {
      props: { open: model.open, items: p.props.items, parentItem: p.props.item },
      onEmit: {
        RequestedOpen: () => RightSubmenuMessage.RequestedOpenSubmenu(),
        RequestedClose: () => RightSubmenuMessage.RequestedCloseSubmenu(),
        Picked: ({ value }) => RightSubmenuMessage.PickedSubmenuItem({ value }),
        Highlighted: () => undefined,
        RequestedQuery: () => undefined,
        Settled: () => undefined,
      },
      parts: (submenu) => submenu,
    }),
});

type Item = Omit<RightMenuItem, "children">;

export const RightMenu = Html.component({
  name: "RightMenu",
  props: RightMenuProps,
  model: Schema.Null,
  message: RightMenuMessage,
  events: RightMenuEvents,
  restore: false,
}).make({
  init: () => null,
  update: {
    RequestedOpenMenu: ($, { triggerId }) => {
      const target = targetOf(triggerId);
      return target === undefined ? $.model : $.emit(RightMenuEvents.RequestedOpen({ target }));
    },
    RequestedCloseMenu: ($) => $.emit(RightMenuEvents.RequestedClose()),
    PickedItem: ($, { value }) => {
      const does = findItem($.props.menu, value)?.does;
      return does === undefined ? $.model : $.emit(RightMenuEvents.Chose({ does }));
    },
  },
  parts: (p) =>
    p.child(Menu, {
      props: { open: p.props.open, items: rootItems(p.props.menu) },
      onEmit: {
        RequestedOpen: ({ triggerId }) => RightMenuMessage.RequestedOpenMenu({ triggerId }),
        RequestedClose: () => RightMenuMessage.RequestedCloseMenu(),
        Picked: ({ value }) => RightMenuMessage.PickedItem({ value }),
        Highlighted: () => undefined,
        RequestedQuery: () => undefined,
        Settled: () => undefined,
      },
      parts: (menu) =>
        p.child(RightMenuProvider, {
          onEmit: { Picked: ({ value }) => RightMenuMessage.PickedItem({ value }) },
          parts: () => {
            const text = <M>(h: Html.H<M>, item: Item) =>
              item.swatch !== undefined
                ? [h.span.class("ui-right-menu-dot").style({ background: item.swatch })]
                : [
                    h.span.class("ui-right-menu-text").children(item.label),
                    item.checked === true &&
                      h.span.class("ui-right-menu-check").attr("aria-label", "now").children("✓"),
                    item.kbds !== undefined &&
                      item.kbds.length > 0 &&
                      h.span
                        .class("ui-right-menu-keys")
                        .children(item.kbds.map((key) => Kbd(h, key))),
                  ];
            const itemClass = (item: Item) => [
              "ui-right-menu-item",
              item.destructive === true && "destructive",
              item.swatch !== undefined && "swatch",
              item.checked === true && "checked",
            ];
            const entry = <M>(h: Html.H<M>, item: RightMenuItem, value: string) => {
              if (item.children === undefined || item.children.length === 0) {
                const element = h.div.class(...itemClass(item));
                return menu
                  .item({
                    element:
                      item.swatch === undefined
                        ? element
                        : element.attr("aria-label", item.label).attr("title", item.label),
                    value,
                  })
                  .children(text(h, item));
              }
              const children = item.children;
              return RightSubmenu(h, {
                key: value,
                props: {
                  item: value,
                  items: children.map((child, c) => kitItem(child, `${value}.${c}`)),
                },
                view: (submenu) =>
                  h.div.class("ui-right-menu-contents").children(
                    menu
                      .item({
                        element: submenu.submenuTrigger(h.div.class(...itemClass(item))),
                        value,
                      })
                      .children(
                        h.span.class("ui-right-menu-text").children(item.label),
                        h.span
                          .class("ui-right-menu-more")
                          .attr("aria-hidden", "true")
                          .children("›"),
                      ),
                    submenu.positioner(h.div.class("ui-right-menu")).children(
                      submenu.popup(h.div.class("ui-right-menu-popup")).children(
                        h.div.class("ui-right-menu-group").children(
                          children.map((child, c) =>
                            submenu
                              .item({
                                element: h.div.class(...itemClass(child)),
                                value: `${value}.${c}`,
                              })
                              .children(text(h, child)),
                          ),
                        ),
                      ),
                    ),
                  ),
              });
            };
            return {
              // Marks an element the menu opens on. `key` names it in `RequestedOpen`.
              target: <B extends View.PartTarget<"div">>(element: B, key: string) =>
                // `attr` on a part target is typed loosely: keep the element's own type, with what
                // its children require.
                menu.contextTrigger(element.attr("id", p.id("target", key)) as B),
              // The menu itself, drawn anywhere in the consumer's view: it shows in the top layer.
              popup: <M>(h: Html.H<M>) =>
                menu.positioner(h.div.class("ui-right-menu")).children(
                  menu.popup(h.div.class("ui-right-menu-popup")).children(
                    p.props.menu.map((group, g) => {
                      const name = `g${g}`;
                      const swatches =
                        group.length > 0 && group.every((item) => item.swatch !== undefined);
                      return menu
                        .group({
                          element: h.div
                            .class("ui-right-menu-group", swatches && "swatches")
                            .key(name),
                          group: name,
                        })
                        .children(
                          group.map((item, i) =>
                            item.type === "label"
                              ? menu
                                  .groupLabel({
                                    element: h.div.class("ui-right-menu-label"),
                                    group: name,
                                  })
                                  .children(item.label)
                              : entry(h, item, valueOf(g, i)),
                          ),
                        );
                    }),
                  ),
                ),
            };
          },
        }),
    }),
});
