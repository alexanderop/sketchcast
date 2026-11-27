// A key as a person sees it. Takes the editor's key
// names ("meta", "shift", "arrowup", "k") and draws the platform's glyph.
import type { Html } from "@effect/ui/html";

import { IS_MAC, keyLabel } from "./Kbd.logic.ts";
import "./Kbd.css";

export const Kbd = <M>(h: Html.H<M>, value: string) =>
  h.kbd.class("ui-kbd").children(keyLabel(value, IS_MAC));
