<script setup lang="ts">
import { onBeforeUnmount, ref } from "vue";

const count = ref(0);
const resetting = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;

function resetAfterDelay() {
  if (resetting.value) return;
  resetting.value = true;
  timer = setTimeout(() => {
    count.value = 0;
    resetting.value = false;
    timer = undefined;
  }, 1000);
}

onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <div class="counter">
    <output aria-label="Count">{{ count }}</output>
    <div class="actions">
      <button class="increment" @click="count++">+1</button>
      <button class="reset" :disabled="resetting" @click="resetAfterDelay">
        {{ resetting ? "Resetting…" : "Reset in 1 second" }}
      </button>
    </div>
    <div class="progress" :class="{ running: resetting }" aria-hidden="true"><span /></div>
  </div>
</template>
