import { DevTools } from "@effect/ui-devtools";
import { BrowserHost } from "@effect/ui/html";
import { Effect, Layer } from "effect";
import { createApp } from "vue";
import VueProfile from "./VueProfile.vue";
import { Profile, Profiles, SaveProfile } from "./EffectProfile";
import { saveProfile } from "./api";
import "./style.css";

createApp(VueProfile).mount("#vue");
const target = document.querySelector<HTMLElement>("#effect")!;
BrowserHost.mount(Profile, {}, target).pipe(
  Layer.provide(SaveProfile.layer),
  Layer.provide(DevTools.layer({ position: "BottomRight" })),
  Layer.provide(Layer.succeed(Profiles, { save: name => Effect.tryPromise({ try: () => saveProfile(name), catch: () => new Error("Profile unavailable") }) })),
  Layer.launch, Effect.runFork
);
const mode = document.querySelector<HTMLSelectElement>("select")!;
mode.disabled = true;
fetch("/api/mode").then(r => r.text()).then(value => { mode.value = value; mode.disabled = false; });
mode.onchange = async () => { await fetch("/api/mode", { method: "PUT", body: mode.value }); };
