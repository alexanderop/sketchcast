// The browser's entry: reads what this browser remembers once, then mounts the editor. Only the
// host and, while developing, the inspector are provided here; the editor provides its own Layers.
import "./style.css";
import { DevTools } from "@effect/ui-devtools";
import { Router } from "@effect/ui";
import { BrowserHost, BrowserRouter } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { Editor } from "./Editor.ts";
import { AppRoute } from "./routes.ts";
import { Preferences, readInitialPreferences } from "./services/Preferences.ts";

const initialPreferences = Effect.runSync(
  readInitialPreferences.pipe(Effect.provide(Preferences.layerBrowser)),
);

// The address is read once for the first route, and the Router reports every later one. It
// leaves scroll, focus and announcements alone: selecting a scene rewrites the address, and that
// is not a page change.
const Main = BrowserHost.mount(
  Editor,
  Effect.map(Router.props(AppRoute), ({ route }) => ({ initialPreferences, route })),
  document.getElementById("app")!,
).pipe(
  Layer.provide(
    BrowserRouter.layer({ routes: AppRoute, scroll: false, focus: false, announce: false }),
  ),
  Layer.provide(import.meta.env.DEV ? DevTools.layer({ position: "BottomRight" }) : Layer.empty),
);

Layer.launch(Main).pipe(Effect.runFork);
