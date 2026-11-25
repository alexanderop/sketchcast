import { describe } from "@effect/vitest";

import { createOxlintRuleHarness } from "../test/utils.ts";

const script = createOxlintRuleHarness("sketchcast/no-unreasoned-watch-sync", {
  filename: "state.ts",
});
const component = createOxlintRuleHarness("sketchcast/no-unreasoned-watch-sync", {
  filename: "Widget.vue",
});

describe("sketchcast/no-unreasoned-watch-sync", () => {
  script.invalid(
    "rejects a watch that copies its source into a ref",
    "watch(count, (value) => { double.value = value * 2; });",
  );
  script.invalid(
    "rejects an expression-bodied watch",
    "watch(() => props.items, (items) => (total.value = items.length));",
  );
  script.invalid(
    "rejects a watchEffect that only assigns",
    "watchEffect(() => { a.value = b.value; });",
  );
  script.valid(
    "allows a watch with a side effect",
    'watch(tab, (value) => localStorage.setItem("tab", value));',
  );
  script.valid(
    "allows a watch that assigns and does something else",
    "watch(name, (value) => { selected.value = 0; load(value); });",
  );
  script.valid(
    "allows an async watch",
    "watch(name, async (value) => { state.value = await load(value); });",
  );
  script.valid("allows computed", "const double = computed(() => count.value * 2);");

  // Proves the plugin reads the script block of a single-file component.
  component.invalid(
    "rejects it inside <script setup>",
    [
      '<script setup lang="ts">',
      'import { ref, watch } from "vue";',
      "const count = ref(1);",
      "const double = ref(2);",
      "watch(count, (value) => { double.value = value * 2; });",
      "</script>",
      "<template><p>{{ double }}</p></template>",
    ].join("\n"),
  );
  component.valid(
    "allows computed inside <script setup>",
    [
      '<script setup lang="ts">',
      'import { computed, ref } from "vue";',
      "const count = ref(1);",
      "const double = computed(() => count.value * 2);",
      "</script>",
      "<template><p>{{ double }}</p></template>",
    ].join("\n"),
  );
});
