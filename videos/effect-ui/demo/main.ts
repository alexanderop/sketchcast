import { DevTools } from "@effect/ui-devtools";
import { BrowserHost } from "@effect/ui/html";
import { Effect, Layer } from "effect";
import { createApp } from "vue";
import { EffectCounter } from "./EffectCounter.ts";
import VueCounter from "./VueCounter.vue";
import "./style.css";

const target = document.getElementById("effect-counter");
if (!target) throw new Error("Missing Effect UI mount point");

createApp(VueCounter).mount("#vue-counter");

const counter = BrowserHost.mount(EffectCounter, {}, target).pipe(
  Layer.provide(DevTools.layer({ position: "BottomRight" })),
);
Layer.launch(counter).pipe(Effect.runFork);
