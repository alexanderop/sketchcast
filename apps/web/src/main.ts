// The browser's entry: reads what this browser remembers once, then mounts the editor. Only the
// host and, while developing, the inspector are provided here; the editor provides its own Layers.
import "./style.css";
import { DevTools } from "@effect/ui-devtools";
import { BrowserHost } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { Editor } from "./Editor.ts";
import { Preferences, readInitialPreferences } from "./services/Preferences.ts";

const initialPreferences = Effect.runSync(
  readInitialPreferences.pipe(Effect.provide(Preferences.layerBrowser)),
);

const Main = BrowserHost.mount(
  Editor,
  { initialPreferences },
  document.getElementById("app")!,
).pipe(
  Layer.provide(import.meta.env.DEV ? DevTools.layer({ position: "BottomRight" }) : Layer.empty),
);

Layer.launch(Main).pipe(Effect.runFork);
