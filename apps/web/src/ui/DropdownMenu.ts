import type { Html } from "@effect/ui/html";
import { Menu, type MenuItem } from "@effect/ui-kit";
import { Button } from "./Controls.ts";
import "./Menu.css";

export const DropdownMenu = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly open: boolean;
    readonly items: ReadonlyArray<MenuItem>;
    readonly onOpen: M;
    readonly onClose: M;
    readonly onPick: (value: string) => M;
  },
) =>
  Menu(h, {
    props: { open: options.open, items: options.items },
    onEmit: {
      RequestedOpen: () => options.onOpen,
      RequestedClose: () => options.onClose,
      Picked: ({ value }) => options.onPick(value),
      Highlighted: () => undefined,
      RequestedQuery: () => undefined,
      Settled: () => undefined,
    },
    view: (menu) =>
      h.span
        .class("ui-right-menu-contents")
        .children(
          menu.trigger({ element: Button(h) }).children(options.label),
          menu
            .positioner(h.div.class("ui-right-menu"))
            .children(
              menu
                .popup(h.div.class("ui-right-menu-popup"))
                .children(
                  h.div
                    .class("ui-right-menu-group")
                    .children(
                      options.items.map((item) =>
                        menu
                          .item({ element: h.div.class("ui-right-menu-item"), value: item.value })
                          .children(item.label),
                      ),
                    ),
                ),
            ),
        ),
  });
