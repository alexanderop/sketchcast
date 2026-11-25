import { registryKey } from "@effect/atom-vue";
import ui from "@nuxt/ui/vue-plugin";
import { createApp } from "vue";

import App from "./App.vue";
import { registry } from "./rpc/client";
import "./style.css";

createApp(App).use(ui).provide(registryKey, registry).mount("#app");
