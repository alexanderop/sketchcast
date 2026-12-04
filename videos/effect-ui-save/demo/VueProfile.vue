<script setup lang="ts">
import { ref } from "vue";
import { saveProfile } from "./api";
const name = ref("Alex");
const status = ref("Ready");
async function save() {
  status.value = "Saving…";
  try {
    await saveProfile(name.value);
    status.value = "Saved";
  } catch {
    status.value = "Couldn’t save";
  }
}
</script>
<template>
  <label>Display name<input v-model="name" :disabled="status === 'Saving…'" /></label>
  <button :disabled="status === 'Saving…'" @click="save">Save</button>
  <output>{{ status }}</output>
</template>
