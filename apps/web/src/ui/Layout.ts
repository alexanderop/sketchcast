import type { Html } from "@effect/ui/html";
import "./Layout.css";

export const ScrollArea = <M>(h: Html.H<M>, inset: "normal" | "list" | "pad" | "flush" = "flush") =>
  h.div.class("ui-scroll", inset).attr("tabindex", "0");

export const Panel = <M>(h: Html.H<M>, side: "left" | "right" | "middle") =>
  (side === "middle" ? h.main : h.aside).class("ui-panel", side);
export const PanelHeader = <M>(h: Html.H<M>) => h.div.class("ui-panel-title");
export const Toolbar = <M>(h: Html.H<M>, label: string) =>
  h.div.class("ui-toolbar").attrs({ role: "group", "aria-label": label });
export const Separator = <M>(h: Html.H<M>) => h.hr.class("ui-separator");
export const Tabs = <M>(h: Html.H<M>, label: string) =>
  h.div.class("ui-tabs").attrs({ role: "tablist", "aria-label": label });
export const TabButton = <M>(h: Html.H<M>, id: string, selected: boolean) =>
  h.button.class("ui-tab").attrs({
    type: "button",
    id: `tab-${id}`,
    role: "tab",
    "aria-selected": String(selected),
    "aria-controls": `tabpanel-${id}`,
    tabindex: selected ? "0" : "-1",
  });
export const tabPanelAttrs = (id: string) => ({
  id: `tabpanel-${id}`,
  role: "tabpanel",
  "aria-labelledby": `tab-${id}`,
});
