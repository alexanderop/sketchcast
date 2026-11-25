<script setup lang="ts">
// A scene at thumbnail size, drawn from its data: real code, the real claim,
// the real screenshot. It is used in the outline and on the timeline.
import { computed } from "vue";
import type { SceneData } from "./types";
import { nodesOf } from "./scenes";

const props = defineProps<{ name: string; scene: SceneData }>();
const image = computed(() =>
  props.scene.image
    ? `/media/${props.name}/shot/${String(props.scene.image).replace(/^shots\//, "")}`
    : "",
);
const nodes = computed(() => nodesOf(props.scene).slice(0, 4));
const clip = computed(() =>
  props.scene.video
    ? `/media/${props.name}/file/${props.scene.video}#t=${(props.scene.from ?? 0) + 1}`
    : "",
);
// A blocks scene is shown by its first piece of code, or its first text.
const lead = computed(
  () =>
    (props.scene.blocks ?? []).find((b: any) => b.block === "code") ??
    (props.scene.blocks ?? [])[0],
);
</script>

<template>
  <div class="card" :class="scene.type">
    <template v-if="scene.type === 'code'">
      <pre><span v-for="(line, i) in String(scene.code).split('\n').slice(0, 4)" :key="i" :class="{ dim: scene.focus && !scene.focus.includes(i + 1) }">{{ line || " " }}
</span></pre>
      <i v-if="scene.verdict" class="dot" :class="{ ok: scene.verdict.ok }" />
    </template>
    <span v-else-if="scene.type === 'statement'" class="loud">{{ scene.text }}</span>
    <span v-else-if="scene.type === 'keyword'" class="word">{{ scene.text }}</span>
    <template v-else-if="scene.type === 'shot'">
      <img v-if="image" :src="image" alt="" loading="lazy" />
      <span
        v-if="scene.focus"
        class="region"
        :style="{
          left: `${scene.focus.x * 100}%`,
          top: `${scene.focus.y * 100}%`,
          width: `${scene.focus.w * 100}%`,
          height: `${scene.focus.h * 100}%`,
        }"
      />
    </template>
    <template v-else-if="scene.type === 'clip'">
      <video v-if="clip" :src="clip" muted preload="metadata" />
      <i class="rec" />
    </template>
    <template v-else-if="scene.type === 'blocks' && lead">
      <pre
        v-if="lead.block === 'code'"
      ><span v-for="(line, i) in String(lead.code).split('\n').slice(0, 4)" :key="i">{{ line || " " }}
</span></pre>
      <pre
        v-else-if="lead.lines"
      ><span v-for="(line, i) in lead.lines.slice(0, 4)" :key="i">{{ line || " " }}
</span></pre>
      <span v-else class="word">{{
        lead.text ?? lead.items?.[0] ?? lead.bars?.map((bar: any) => bar.label).join(" vs ") ?? ""
      }}</span>
      <i v-if="scene.layout === 'split'" class="half" />
    </template>
    <div v-else-if="scene.type === 'sketch'" class="nodes">
      <span
        v-for="node in nodes"
        :key="node.id"
        :class="{ box: (node as any).box, accent: (node as any).accent }"
        >{{ node.text.split("\n")[0] }}</span
      >
    </div>
  </div>
</template>

<style scoped>
.card {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  border-radius: inherit;
  background: #13171d;
  display: grid;
  place-items: center;
  container-type: size;
}
pre {
  margin: 0;
  padding: 6% 7%;
  width: 100%;
  height: 100%;
  font-family: var(--mono);
  font-size: clamp(5px, 9cqh, 11px);
  line-height: 1.5;
  color: #c9b8ff;
  overflow: hidden;
}
pre span {
  display: block;
  white-space: pre;
}
pre .dim {
  opacity: 0.35;
}
.dot {
  position: absolute;
  right: 6%;
  bottom: 10%;
  width: 14cqh;
  height: 14cqh;
  max-width: 12px;
  max-height: 12px;
  border-radius: 3px;
  background: var(--rec);
}
.dot.ok {
  background: var(--good);
}
.loud {
  padding: 0 6%;
  text-align: center;
  font-weight: 900;
  text-transform: uppercase;
  font-size: clamp(6px, 15cqh, 15px);
  line-height: 1.1;
  color: #fff;
  text-shadow:
    0 0 2px #000,
    0 0 2px #000;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
}
.word {
  font-family: var(--mono);
  font-weight: 600;
  font-size: clamp(7px, 20cqh, 16px);
  border-bottom: 2px solid var(--accent);
  padding-bottom: 1px;
  max-width: 90%;
  overflow: hidden;
  white-space: nowrap;
}
video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: top;
  opacity: 0.8;
}
.rec {
  position: absolute;
  right: 6%;
  top: 12%;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--rec);
}
.half {
  position: absolute;
  left: 50%;
  top: 12%;
  bottom: 12%;
  width: 1px;
  background: var(--line);
}
img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: top;
  opacity: 0.75;
}
.region {
  position: absolute;
  border: 1.5px solid var(--accent);
  border-radius: 2px;
  box-shadow: 0 0 0 100vmax rgba(12, 15, 19, 0.45);
}
.nodes {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  justify-content: center;
  padding: 0 6%;
  font-family: var(--hand);
  font-size: clamp(6px, 13cqh, 13px);
  line-height: 1.1;
}
.nodes span {
  white-space: nowrap;
}
.nodes .box {
  padding: 0 4px;
  border: 1px solid var(--ink);
  border-radius: 4px;
}
.nodes .accent {
  color: var(--accent);
  border-color: var(--accent);
}
</style>
