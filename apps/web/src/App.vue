<script setup lang="ts">
// The editor. On the left the script as a list of scenes, in the middle the
// picture and the voice timeline, on the right the form for the selected scene
// or the chat. Every edit, by hand or by the agent, ends up in script.json.
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  useTemplateRef,
  watch,
} from "vue";
import {
  clock60,
  copyScene as copySceneAt,
  insertScene,
  moveScene as moveSceneBy,
  namesOfIdea,
  nextToRecord,
  partViews,
  placeScene as placeSceneBefore,
  problemsOfScene,
  removeScene as removeSceneAt,
} from "./App.logic";
import { useAtomValue } from "@effect/atom-vue";
import { api } from "./rpc/commands";
import { namesOf, refreshVideos, videosAtom } from "./rpc/queries";
import {
  draftOf,
  type DraftVideo,
  type Peaks,
  type Picked,
  type Program,
  type SceneData,
  type VideoState,
} from "./types";
import Chat from "./Chat.vue";
import Outline from "./Outline.vue";
import SceneForm from "./SceneForm.vue";
import Monitor from "./Monitor.vue";
import { KINDS, wordsIn } from "./scenes";
import Teleprompter from "./Teleprompter.vue";
import Timeline from "./Timeline.vue";

type Script = DraftVideo;

const videoList = useAtomValue(() => videosAtom);
const videos = computed(() => namesOf(videoList.value));
const state = ref<VideoState>();
// The script as you are editing it. It is written to disk a moment after each change, if it is valid.
const draft = ref<Script>();
const problems = ref<ReadonlyArray<string>>([]);
const unsaved = ref(false);
const busy = ref("");
const waited = ref(0);
const error = ref("");
const notice = ref("");
const warnings = ref<ReadonlyArray<string>>([]);
const recording = ref<number>();
const agentWorking = ref(false);
const tab = ref<"edit" | "chat">(
  localStorage.getItem("sketchcast-tab") === "chat" ? "chat" : "edit",
);
const showRendered = ref(false);
const creating = ref(false);
const idea = ref("");
const newName = ref("");
const seed = ref<{ id: number; text: string; review?: boolean }>();
// The monitor shows the wide video, or the same scenes laid out as a tall Short.
const tallView = ref(false);
const program = ref<Program>();
const playing = ref(false);
const picked = ref<Picked>();
const timelineHeight = ref(Number(localStorage.getItem("sketchcast-timeline")) || 196);
const monitor = useTemplateRef<InstanceType<typeof Monitor>>("monitor");
const selectedScene = ref(0);
const peaks = ref<ReadonlyArray<Peaks>>([]);
const time = ref(0);
const selectedLine = ref<number>();
const auditioning = ref("");
const playingPart = ref(-1);
let draftAudio: HTMLAudioElement | undefined;
let clock: ReturnType<typeof setInterval> | undefined;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let poll: ReturnType<typeof setInterval> | undefined;
let saves = 0;

watch(tab, (value) => localStorage.setItem("sketchcast-tab", value));

const scenes = computed<SceneData[]>(() => draft.value?.parts.flatMap((part) => part.scenes) ?? []);
const scene = computed(() => scenes.value[selectedScene.value]);
const parts = computed(() => partViews(draft.value?.parts ?? [], state.value?.lines ?? []));
const recorded = computed(
  () => state.value?.lines.filter((line) => line.source === "recorded").length ?? 0,
);
const next = computed(() => nextToRecord(parts.value));
const sceneProblems = computed(() => problemsOfScene(problems.value, selectedScene.value).scene);
const otherProblems = computed(() => problemsOfScene(problems.value, selectedScene.value).other);
const timecode = (seconds: number) => clock60(seconds);

/** Takes a new state from the server. The draft follows it unless you have changes that are not saved yet. */
function adopt(next: VideoState, keepDraft = false) {
  state.value = next;
  if (!keepDraft || !draft.value) {
    draft.value = reactive(draftOf(next.video));
    problems.value = [];
    unsaved.value = false;
  }
  selectedScene.value = Math.min(
    selectedScene.value,
    next.video.parts.flatMap((part) => part.scenes).length - 1,
  );
}

/** Runs something slow, shows what is happening and for how long, and reports whether it worked. */
async function run(
  label: string,
  work: () => Promise<VideoState | undefined>,
  keepDraft = false,
): Promise<boolean> {
  busy.value = label;
  waited.value = 0;
  error.value = "";
  notice.value = "";
  clock = setInterval(() => waited.value++, 1000);
  try {
    const result = await work();
    if (result) adopt(result, keepDraft);
    return true;
  } catch (cause) {
    error.value = (cause as Error).message;
    return false;
  } finally {
    clearInterval(clock);
    busy.value = "";
  }
}

/** Writes the draft to disk. A draft that breaks a rule stays in the editor, with the reason shown, until it is fixed. */
async function save() {
  clearTimeout(saveTimer);
  if (!draft.value || !state.value) return;
  const mine = ++saves;
  try {
    const result = await api.save(state.value.name, draft.value);
    if (mine !== saves) return;
    problems.value = result.problems;
    unsaved.value = result.problems.length > 0;
    if (!result.problems.length) state.value = result.state;
  } catch (cause) {
    error.value = (cause as Error).message;
  }
}
function changed() {
  unsaved.value = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 600);
}

function addScene(part: number, at: number, kind: number) {
  const blank = KINDS[kind]!.blank(state.value!.shots[0], state.value!.clips[0]);
  selectedScene.value = insertScene(draft.value!.parts, part, at, blank);
  tab.value = "edit";
  void save();
}
function removeScene(index: number) {
  selectedScene.value = removeSceneAt(draft.value!.parts, index);
  void save();
}
function copyScene(index: number) {
  selectedScene.value = copySceneAt(draft.value!.parts, index);
  void save();
}
function moveScene(index: number, by: number) {
  selectedScene.value = moveSceneBy(draft.value!.parts, index, by);
  void save();
}
function placeScene(from: number, before: number) {
  selectedScene.value = placeSceneBefore(draft.value!.parts, from, before);
  void save();
}
// A word the AI voice gets wrong, and the spelling that makes it say it right.
const newWord = ref("");
const newSpelling = ref("");
function addWord() {
  (draft.value!.pronounce ??= {})[newWord.value.trim()] = newSpelling.value.trim();
  newWord.value = newSpelling.value = "";
  changed();
}
const thumbnail = ref("");
const short = ref("");
const shortPart = ref(0);
function setThumbnail(field: "text" | "kicker" | "image", value: string) {
  if (field === "text")
    draft.value!.thumbnail = value.trim() ? { ...draft.value!.thumbnail, text: value } : undefined;
  else if (draft.value!.thumbnail) draft.value!.thumbnail[field] = value || undefined;
  changed();
}
const makeThumbnail = () =>
  run("Making the thumbnail", async () => {
    await save();
    thumbnail.value = (await api.thumbnail(state.value!.name)).file;
    return undefined;
  });
/** A Short is built on its own, laid out for a tall picture. It does not need the wide render. */
async function makeShort() {
  await save();
  await run("Making the vertical Short", async () => {
    short.value = (await api.short(state.value!.name, shortPart.value || undefined)).file;
    return undefined;
  });
}
function addPart() {
  draft.value!.parts.push({ name: "New part", scenes: [] });
  void save();
}
function renamePart(part: number, name: string) {
  draft.value!.parts[part]!.name = name.trim() || draft.value!.parts[part]!.name;
  void save();
}
function removePart(part: number) {
  draft.value!.parts.splice(part, 1);
  void save();
}
async function upload(file: File) {
  const result = await api.upload(state.value!.name, file);
  state.value = result.state;
  if (scene.value?.type === "shot" && result.image.startsWith("shots/")) {
    scene.value.image = result.image;
    scene.value.focus = undefined;
    void save();
  }
  if (scene.value?.type === "clip" && result.image.startsWith("clips/")) {
    scene.value.video = result.image;
    // Filmed footage arrives with what was said in it. That becomes the caption, ready to correct.
    if (result.said && scene.value.sound)
      scene.value.say = result.said.split(/\s+/).slice(0, 26).join(" ");
    void save();
  }
}

/** Music plays quietly under the whole video. Pick a file to add it, or remove it again. */
async function setMusic(event?: Event) {
  const file = (event?.target as HTMLInputElement | undefined)?.files?.[0];
  if (file) {
    const result = await api.upload(state.value!.name, file);
    state.value = result.state;
    draft.value!.music = { file: result.image };
  } else {
    draft.value!.music = undefined;
  }
  void save();
}

/** Asks Claude to look at every scene's picture and fix what looks wrong. */
function review() {
  tab.value = "chat";
  seed.value = {
    id: Date.now(),
    text: "Review how this video looks. Use the review-video skill. Do not change anything yet: list what you would fix, most important first, and wait for me to say which ones.",
    review: true,
  };
}

/** Starts a new video from an idea: an empty script, then the idea goes to Claude, which answers with three storylines. */
async function createVideo() {
  const text = idea.value.trim();
  const { name, title } = namesOfIdea(text, newName.value);
  if (!text) return;
  const made = await run("Creating the video", async () => {
    const created = await api.create(name, title);
    refreshVideos();
    return created;
  });
  if (!made) return;
  creating.value = false;
  idea.value = "";
  newName.value = "";
  selectedScene.value = 0;
  tab.value = "chat";
  await nextTick();
  seed.value = {
    id: Date.now(),
    text: `Make a new video from this idea. Use the new-video skill.\n\n${text}`,
  };
}

const open = (name: string) => run("Loading", () => api.load(name));
const generate = () =>
  run("Generating the AI voice. This takes about as long as the audio itself", () =>
    api.voice(state.value!.name),
  );
const render = () =>
  run("Rendering the video", async () => {
    await save();
    const result = await api.render(state.value!.name);
    warnings.value = result.warnings;
    showRendered.value = true;
    return result.state;
  });
const discard = (part: number) =>
  run("Removing your recording", () => api.discard(state.value!.name, part));
const undo = () => run("Undoing", () => api.undoEdit(state.value!.name));
const redo = () => run("Redoing", () => api.redoEdit(state.value!.name));

/** Saves the finished video to your Downloads folder. Renders first when the preview is out of date. */
async function exportVideo() {
  if ((!state.value!.rendered || state.value!.stale) && !(await render())) return;
  const link = document.createElement("a");
  link.href = `/media/${state.value!.name}/video?download=1&v=${state.value!.rendered}`;
  link.click();
  notice.value = `Exported "${state.value!.video.title}.mp4" to your downloads. The file is also at ${state.value!.file?.path}`;
}

/** Plays the current voice of a part, sentence after sentence, to get a feeling for it. */
function listen(part: number, position = 0) {
  draftAudio?.pause();
  const line = parts.value[part]!.lines[position];
  if (!line || line.source === "none" || (position === 0 && playingPart.value === part)) {
    playingPart.value = -1;
    return;
  }
  playingPart.value = part;
  draftAudio = new Audio(`/media/${state.value!.name}/voice/${line.index}?t=${Date.now()}`);
  draftAudio.addEventListener("ended", () => listen(part, position + 1), { once: true });
  void draftAudio.play();
}

function record(part: number) {
  draftAudio?.pause();
  playingPart.value = -1;
  auditioning.value = "";
  recording.value = part;
}

const chosen = computed(() =>
  selectedLine.value === undefined ? undefined : state.value?.lines[selectedLine.value],
);

const seekTo = (seconds: number) => monitor.value?.seek(seconds);

function selectScene(index: number) {
  selectedScene.value = index;
  selectedLine.value = undefined;
  picked.value = undefined;
  tab.value = "edit";
  // Stop on the frame where the scene is complete, so everything on it can be clicked.
  monitor.value?.showScene(index);
}
function selectLine(line: number) {
  selectedLine.value = line;
  selectedScene.value = state.value!.lines[line]!.scene;
  picked.value = undefined;
  tab.value = "edit";
  seekTo(state.value!.lines[line]!.start);
}

/** Something on the picture was clicked: open its scene and bring its field into view. */
function pick(hit: Picked & { alt?: boolean }) {
  selectedScene.value = hit.scene;
  selectedLine.value = undefined;
  tab.value = "edit";
  picked.value = hit.edit
    ? { scene: hit.scene, edit: hit.edit, line: hit.line, quiet: hit.quiet }
    : undefined;
  // Option-click on a line of code keeps it bright or lets it dim.
  const target = scenes.value[hit.scene];
  if (hit.alt && hit.edit === "code" && hit.line && target) {
    const focus = new Set<number>(target.focus ?? []);
    if (!focus.delete(hit.line)) focus.add(hit.line);
    target.focus = focus.size ? [...focus].sort((x, y) => x - y) : undefined;
    changed();
  }
}

// When playback stops, the scene under the playhead becomes the selected one.
function onPlaying(now: boolean) {
  playing.value = now;
  const at = program.value?.scenes.findLastIndex((s) => time.value >= s.start) ?? -1;
  if (!now && at >= 0) selectedScene.value = at;
}

/** Plays one version of the selected sentence, so you can compare your take with the draft. */
function audition(source: "ai" | "recorded") {
  draftAudio?.pause();
  if (auditioning.value === source) {
    auditioning.value = "";
    return;
  }
  auditioning.value = source;
  draftAudio = new Audio(
    `/media/${state.value!.name}/voice/${chosen.value!.index}?source=${source}&t=${Date.now()}`,
  );
  draftAudio.addEventListener("ended", () => (auditioning.value = ""), { once: true });
  void draftAudio.play();
}
const use = (source: "ai" | "recorded") =>
  run(
    source === "ai" ? "Switching to the AI draft" : "Switching to your recording",
    () => api.use(state.value!.name, chosen.value!.index, source),
    true,
  );
const removeTake = () =>
  run(
    "Deleting your recording of this sentence",
    () => api.removeLine(state.value!.name, chosen.value!.index),
    true,
  );

// Waveforms are read again whenever a voice file may have changed.
watch(
  () =>
    state.value?.lines
      .map((line) => `${line.source}${line.seconds}${line.hasAi}${line.hasRecorded}`)
      .join(),
  async () => {
    if (state.value) peaks.value = await api.peaks(state.value.name);
  },
);

/** The keys of a video editor. They also arrive from the monitor when the pointer is over the picture. */
function shortcut(key: { key: string; code: string; shift: boolean; meta: boolean }) {
  if (recording.value !== undefined || !monitor.value) return false;
  if (key.meta && key.key.toLowerCase() === "z") void (key.shift ? redo() : undo());
  else if (key.code === "Space") monitor.value.toggle();
  else if (key.key === "ArrowLeft") monitor.value.step(key.shift ? -10 : -1);
  else if (key.key === "ArrowRight") monitor.value.step(key.shift ? 10 : 1);
  else if (key.key === "ArrowUp") monitor.value.jump(-1);
  else if (key.key === "ArrowDown") monitor.value.jump(1);
  else if (key.key === "Home") monitor.value.seek(0);
  else if (key.key === "End") monitor.value.seek(program.value?.total ?? 0);
  else return false;
  return true;
}
function onKey(event: KeyboardEvent) {
  const target = event.target as HTMLElement;
  if (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable) return;
  if (
    shortcut({
      key: event.key,
      code: event.code,
      shift: event.shiftKey,
      meta: event.metaKey || event.ctrlKey,
    })
  )
    event.preventDefault();
}

// Drag the edge between the monitor and the timeline to give one of them more room.
function resizeTimeline(event: PointerEvent) {
  const handle = event.currentTarget as HTMLElement;
  handle.setPointerCapture(event.pointerId);
  const move = (now: PointerEvent) =>
    (timelineHeight.value = Math.min(420, Math.max(150, window.innerHeight - now.clientY)));
  const stop = () => {
    handle.removeEventListener("pointermove", move);
    localStorage.setItem("sketchcast-timeline", String(timelineHeight.value));
  };
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", stop, { once: true });
}

onBeforeUnmount(() => {
  clearInterval(poll);
  window.removeEventListener("keydown", onKey);
});
// The first video opens as soon as the list arrives.
watch(
  videos,
  (names) => {
    if (!state.value && !busy.value && names[0]) void open(names[0]);
  },
  { immediate: true },
);

onMounted(() => {
  window.addEventListener("keydown", onKey);
  // An agent in a terminal may edit the script while the editor is open. Pick the change up, unless you are mid-edit.
  poll = setInterval(async () => {
    if (!state.value || unsaved.value || busy.value || agentWorking.value) return;
    const { version } = await api
      .version(state.value.name)
      .catch(() => ({ version: state.value!.version }));
    if (version !== state.value.version) adopt(await api.load(state.value.name));
  }, 2000);
});
</script>

<template>
  <UApp>
    <div class="app" :style="{ '--tl': `${timelineHeight}px` }">
      <header>
        <span class="brand">sketchcast</span>
        <select
          :value="state?.name"
          aria-label="Video"
          @change="open(($event.target as HTMLSelectElement).value)"
        >
          <option v-for="name in videos" :key="name" :value="name">{{ name }}</option>
        </select>
        <button class="btn accent" :disabled="!!busy" @click="creating = true">+ New video</button>
        <button
          class="btn ghost"
          :disabled="!!busy || !state?.history.undo"
          title="Undo (⌘Z)"
          @click="undo"
        >
          ↶ Undo
        </button>
        <button
          class="btn ghost"
          :disabled="!!busy || !state?.history.redo"
          title="Redo (⇧⌘Z)"
          @click="redo"
        >
          ↷ Redo
        </button>
        <span class="meta saved" :class="{ bad: problems.length }">{{
          problems.length
            ? "not saved: fix the marked fields"
            : unsaved
              ? "saving…"
              : state
                ? "saved"
                : ""
        }}</span>
        <span class="grow" />
        <span v-if="busy" class="meta working">{{ busy }}… {{ waited }} s</span>
        <button
          class="btn ghost"
          :disabled="!!busy || !state || agentWorking"
          title="Claude looks at every scene and fixes what looks wrong"
          @click="review"
        >
          Review
        </button>
        <button class="btn ghost" :disabled="!!busy || !state" @click="generate">
          Generate AI voice
        </button>
        <button
          class="btn"
          :disabled="!!busy || !state || problems.length > 0"
          @click="state?.rendered && !state.stale ? (showRendered = true) : render()"
        >
          {{ state?.rendered && !state.stale ? "Show render" : "Render" }}
        </button>
        <button
          class="btn solid"
          :disabled="!!busy || !state || problems.length > 0"
          @click="exportVideo"
        >
          Export MP4
        </button>
      </header>

      <div v-if="error || notice || otherProblems.length" class="banners">
        <p v-if="error" class="banner bad">{{ error }}</p>
        <p v-if="notice" class="banner good">{{ notice }}</p>
        <p v-for="problem in otherProblems" :key="problem" class="banner bad">{{ problem }}</p>
      </div>

      <div v-if="state && draft" class="panels">
        <!-- left: the script -->
        <aside class="panel left">
          <div class="panel-title">Script</div>
          <div class="scroll">
            <div class="hero">
              <h1>{{ state.video.title }}</h1>
              <p class="meta">
                {{ scenes.length }} scenes · {{ timecode(program?.total ?? state.total) }} · your
                voice {{ recorded }}/{{ state.lines.length }}
              </p>
              <div class="segments" aria-hidden="true">
                <span
                  v-for="line in state.lines"
                  :key="line.index"
                  :class="line.source"
                  :style="{ flexGrow: Math.max(line.seconds, 1) }"
                />
              </div>
              <button class="btn solid wide" :disabled="!!busy" @click="record(next)">
                {{
                  recorded === state.lines.length
                    ? "Record again"
                    : recorded
                      ? `Continue recording with part ${next + 1}`
                      : "Start recording"
                }}
              </button>
              <p class="music meta">
                Music: {{ draft.music ? draft.music.file.replace("music/", "") : "none" }}
                <label class="link"
                  >{{ draft.music ? "change" : "add"
                  }}<input
                    type="file"
                    accept="audio/mpeg,audio/wav,audio/mp4"
                    hidden
                    @change="setMusic"
                /></label>
                <button v-if="draft.music" class="link" @click="setMusic()">remove</button>
              </p>
              <details class="settings">
                <summary>Video settings</summary>
                <label><span>Title</span><input v-model="draft.title" @input="changed" /></label>
                <label class="check"
                  ><input
                    type="checkbox"
                    :checked="draft.sound !== false"
                    @change="
                      draft.sound = ($event.target as HTMLInputElement).checked ? undefined : false;
                      changed();
                    "
                  />
                  Sound effects when things move</label
                >
                <label v-if="draft.music"
                  ><span
                    >Music volume
                    <em>{{ Math.round((draft.music.volume ?? 0.14) * 100) }}%</em></span
                  >
                  <input
                    type="range"
                    min="0.02"
                    max="0.5"
                    step="0.02"
                    :value="draft.music.volume ?? 0.14"
                    @input="
                      draft.music.volume = Number(($event.target as HTMLInputElement).value);
                      changed();
                    "
                  />
                </label>
                <div class="says">
                  <span>How the AI voice says a word</span>
                  <div v-for="(spelling, word) in draft.pronounce ?? {}" :key="word" class="say">
                    <b>{{ word }}</b>
                    <input
                      :value="spelling"
                      :aria-label="`How to say ${word}`"
                      @change="
                        draft.pronounce![word] = ($event.target as HTMLInputElement).value;
                        changed();
                      "
                    />
                    <button
                      class="link"
                      :aria-label="`Remove ${word}`"
                      @click="
                        delete draft.pronounce![word];
                        changed();
                      "
                    >
                      ✕
                    </button>
                  </div>
                  <form class="say" @submit.prevent="addWord">
                    <input v-model="newWord" placeholder="WebMCP" aria-label="Word" />
                    <input
                      v-model="newSpelling"
                      placeholder="web M C P"
                      aria-label="How to say it"
                    />
                    <button class="link" :disabled="!newWord.trim() || !newSpelling.trim()">
                      add
                    </button>
                  </form>
                </div>
              </details>
              <details class="settings">
                <summary>Thumbnail and Short</summary>
                <label
                  ><span
                    >Thumbnail words
                    <em :class="{ over: wordsIn(draft.thumbnail?.text ?? '') > 5 }"
                      >{{ wordsIn(draft.thumbnail?.text ?? "") }} / 5</em
                    ></span
                  >
                  <input
                    :value="draft.thumbnail?.text ?? ''"
                    :placeholder="draft.title.split(/\s+/).slice(0, 5).join(' ')"
                    @input="setThumbnail('text', ($event.target as HTMLInputElement).value)"
                  />
                </label>
                <label
                  ><span>Small line above <em>optional</em></span>
                  <input
                    :value="draft.thumbnail?.kicker ?? ''"
                    :disabled="!draft.thumbnail"
                    placeholder="NEW IN NUXT"
                    @input="setThumbnail('kicker', ($event.target as HTMLInputElement).value)"
                  />
                </label>
                <label
                  ><span>Picture next to the words <em>optional</em></span>
                  <select
                    :value="draft.thumbnail?.image ?? ''"
                    :disabled="!draft.thumbnail"
                    @change="setThumbnail('image', ($event.target as HTMLSelectElement).value)"
                  >
                    <option value="">none</option>
                    <option v-for="shot in state.shots" :key="shot" :value="`shots/${shot}`">
                      {{ shot }}
                    </option>
                  </select>
                </label>
                <button
                  class="btn"
                  :disabled="!!busy || problems.length > 0"
                  @click="makeThumbnail"
                >
                  Make thumbnail
                </button>
                <a
                  v-if="thumbnail"
                  :href="`/media/${state.name}/file/${thumbnail}`"
                  download="thumbnail.png"
                  title="Click to download"
                  ><img
                    class="thumb"
                    :src="`/media/${state.name}/file/${thumbnail}`"
                    alt="The thumbnail"
                /></a>
                <label
                  ><span>Vertical Short <em>9:16, laid out again, with captions</em></span>
                  <select v-model="shortPart">
                    <option :value="0">the whole video</option>
                    <option v-for="(part, p) in draft.parts" :key="p" :value="p + 1">
                      part {{ p + 1 }}: {{ part.name }}
                    </option>
                  </select>
                </label>
                <button class="btn" :disabled="!!busy || problems.length > 0" @click="makeShort">
                  Make Short
                </button>
                <a
                  v-if="short"
                  class="link"
                  :href="`/media/${state.name}/file/${short}`"
                  :download="short.split('?')[0]!.replace('out/', '')"
                  >Download {{ short.split("?")[0]!.replace("out/", "") }}</a
                >
              </details>
              <details v-if="state.advice.length" class="advice">
                <summary>
                  {{ state.advice.length }} tip{{ state.advice.length > 1 ? "s" : "" }} from the
                  critic
                </summary>
                <ul>
                  <li v-for="tip in state.advice" :key="tip">{{ tip }}</li>
                </ul>
              </details>
            </div>
            <Outline
              :state="state"
              :parts="parts"
              :selected="selectedScene"
              :busy="!!busy"
              :playing-part="playingPart"
              @select="selectScene"
              @add="addScene"
              @remove="removeScene"
              @move="moveScene"
              @copy="copyScene"
              @add-part="addPart"
              @rename-part="renamePart"
              @remove-part="removePart"
              @record="record"
              @listen="listen"
            />
          </div>
        </aside>

        <!-- middle: the program monitor -->
        <main class="panel middle">
          <div class="panel-title">
            Program
            <span class="shape" role="group" aria-label="Shape of the picture">
              <button
                :class="{ on: !tallView }"
                :aria-pressed="!tallView"
                @click="tallView = false"
              >
                16:9
              </button>
              <button
                :class="{ on: tallView }"
                :aria-pressed="tallView"
                title="The same scenes, laid out as a vertical Short with captions"
                @click="tallView = true"
              >
                9:16 Short
              </button>
            </span>
            <span class="hint"
              >click to select · double-click text to edit · ⌥-click a code line to keep it
              bright</span
            >
          </div>
          <Monitor
            ref="monitor"
            v-model:time="time"
            :name="state.name"
            :video="draft"
            :selected-scene="selectedScene"
            :tall="tallView"
            :picked="picked"
            @playing="onPlaying"
            @program="program = $event"
            @pick="pick"
            @key="shortcut"
            @change="changed"
          />
        </main>

        <!-- right: edit by hand, or ask the agent -->
        <aside class="panel right">
          <div class="tabs">
            <button class="tab" :class="{ on: tab === 'edit' }" @click="tab = 'edit'">
              Inspector
            </button>
            <button class="tab" :class="{ on: tab === 'chat' }" @click="tab = 'chat'">
              Ask Claude<span v-if="agentWorking" class="dot live" />
            </button>
          </div>
          <div v-show="tab === 'edit'" class="scroll pad">
            <p v-if="agentWorking" class="lock">
              Claude is changing the script. Editing by hand is paused until it is done.
            </p>

            <div v-if="chosen" class="voice">
              <p class="meta head">Voice of sentence {{ chosen.index + 1 }}</p>
              <p class="said">{{ chosen.say }}</p>
              <div
                class="version"
                :class="{ active: chosen.source === 'recorded', missing: !chosen.hasRecorded }"
              >
                <strong><span class="key you" /> Your recording</strong>
                <template v-if="chosen.hasRecorded">
                  <button class="btn" @click="audition('recorded')">
                    {{ auditioning === "recorded" ? "Stop" : "Play" }}
                  </button>
                  <button
                    v-if="chosen.source !== 'recorded'"
                    class="btn accent"
                    :disabled="!!busy"
                    @click="use('recorded')"
                  >
                    Use this
                  </button>
                  <span v-else class="meta used">in the video</span>
                  <button class="btn ghost" :disabled="!!busy" @click="removeTake">Delete</button>
                </template>
                <span v-else class="meta">not recorded yet</span>
              </div>
              <div
                class="version"
                :class="{ active: chosen.source === 'ai', missing: !chosen.hasAi }"
              >
                <strong><span class="key ai" /> AI draft</strong>
                <button v-if="chosen.hasAi" class="btn" @click="audition('ai')">
                  {{ auditioning === "ai" ? "Stop" : "Play" }}
                </button>
                <button
                  v-if="chosen.source !== 'ai'"
                  class="btn accent"
                  :disabled="!!busy"
                  @click="use('ai')"
                >
                  {{ chosen.hasAi ? "Use this" : "Generate and use" }}
                </button>
                <span v-else class="meta used">in the video</span>
              </div>
              <div class="row">
                <button class="btn accent" :disabled="!!busy" @click="record(chosen.part)">
                  Record part {{ chosen.part + 1 }} again
                </button>
                <button
                  v-if="parts[chosen.part]!.recorded"
                  class="btn ghost"
                  :disabled="!!busy"
                  @click="discard(chosen.part)"
                >
                  Part back to AI
                </button>
              </div>
            </div>

            <fieldset v-if="scene" :disabled="agentWorking">
              <SceneForm
                :key="selectedScene"
                :name="state.name"
                :scene="scene"
                :index="selectedScene"
                :shots="state.shots"
                :clips="state.clips"
                :problems="sceneProblems"
                :picked="picked"
                @change="changed"
                @upload="upload"
              />
            </fieldset>
          </div>
          <div v-show="tab === 'chat'" class="scroll chat">
            <Chat
              :name="state.name"
              :can-undo="state.history.undo > 0"
              :busy="!!busy"
              :seed="seed"
              :context="
                scene
                  ? `The owner has scene ${selectedScene + 1} (${scene.type}) selected in the editor.`
                  : undefined
              "
              @updated="adopt($event)"
              @changed="generate"
              @working="agentWorking = $event"
            />
          </div>
        </aside>

        <div
          class="grip"
          role="separator"
          aria-label="Resize the timeline"
          @pointerdown.prevent="resizeTimeline"
        />
        <Timeline
          class="dock"
          :state="state"
          :program="program"
          :scenes="scenes"
          :peaks="peaks"
          :time="time"
          :playing="playing"
          :selected-line="selectedLine"
          :selected-scene="selectedScene"
          @seek="seekTo"
          @select-line="selectLine"
          @select-scene="selectScene"
          @reorder="placeScene"
        />
      </div>

      <!-- a new video starts with an idea -->
      <div v-if="creating" class="rendered" @click.self="creating = false">
        <form class="sheet idea" @submit.prevent="createVideo">
          <h2>What is the video about?</h2>
          <p class="meta">
            A release, a feature, a library, a question. Claude looks up the real sources and
            answers with three ways to make it, in the LearnVue format. You pick one.
          </p>
          <textarea
            v-model="idea"
            rows="5"
            placeholder="Vue 3.6 ships Vapor mode. What is it, and should I switch?"
            aria-label="The idea"
            autofocus
          />
          <label class="meta"
            >Folder name, optional
            <input v-model="newName" placeholder="vapor-mode" aria-label="Folder name"
          /></label>
          <div class="row end">
            <button type="button" class="btn ghost" @click="creating = false">Cancel</button>
            <button type="submit" class="btn solid" :disabled="!idea.trim() || !!busy">
              Ask Claude for storylines
            </button>
          </div>
        </form>
      </div>

      <!-- the rendered file, for a last look before you export -->
      <div
        v-if="showRendered && state?.rendered"
        class="rendered"
        @click.self="showRendered = false"
      >
        <div class="sheet">
          <div class="sheet-head">
            <strong>Rendered video</strong>
            <span v-if="state.file" class="meta"
              >{{ clock60(state.file.seconds) }} · {{ state.file.megabytes }} MB · 1080p · 30
              fps</span
            >
            <span v-if="state.stale" class="stale">Out of date</span>
            <span class="grow" />
            <button v-if="state.stale" class="btn" :disabled="!!busy" @click="render">
              Render again
            </button>
            <button class="btn solid" :disabled="!!busy" @click="exportVideo">Export MP4</button>
            <button class="btn ghost" @click="showRendered = false">Close</button>
          </div>
          <video
            :key="state.rendered"
            :src="`/media/${state.name}/video?v=${state.rendered}`"
            controls
            autoplay
          />
          <ul v-if="warnings.length" class="warnings">
            <li v-for="warning in warnings" :key="warning">{{ warning }}</li>
          </ul>
        </div>
      </div>

      <Teleprompter
        v-if="state && recording !== undefined"
        :state="state"
        :parts="parts"
        :start="recording"
        @updated="adopt($event, true)"
        @close="recording = undefined"
      />
    </div>
  </UApp>
</template>

<style scoped>
.app {
  height: 100vh;
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr);
  overflow: hidden;
  background: #0c0f13;
}
header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 14px;
  background: #10141a;
  border-bottom: 1px solid var(--line);
}
header .btn {
  padding: 6px 12px;
}
.brand {
  font-family: var(--hand);
  font-size: 24px;
  line-height: 1;
  padding-bottom: 3px;
  margin-right: 4px;
  background: linear-gradient(var(--accent), var(--accent)) left bottom / 100% 3px no-repeat;
}
header select {
  padding: 6px 10px;
  border: 1.5px solid var(--line);
  border-radius: 9px;
  background: var(--deep);
}
.saved.bad {
  color: var(--rec);
}
.grow {
  flex: 1;
}
.working {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--ink);
}
.working::before {
  content: "";
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 2px solid var(--line);
  border-top-color: var(--accent);
  animation: spin 700ms linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(1turn);
  }
}
.banner {
  margin: 0;
  padding: 7px 16px;
  background: var(--panel);
  border-bottom: 1px solid var(--line);
  font-size: 14px;
}
.banner.bad {
  background: #331a20;
  color: #ffb3bd;
}
.banner.good {
  background: #16291c;
  color: #a9e8b6;
}

/* Three panels over a docked timeline, like a video editor. */
.panels {
  grid-row: 3;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(280px, 350px) minmax(0, 1fr) minmax(320px, 390px);
  grid-template-rows: minmax(0, 1fr) 5px var(--tl);
}
.panel {
  min-height: 0;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  background: #12161c;
}
.left {
  border-right: 1px solid var(--line);
}
.right {
  border-left: 1px solid var(--line);
}
.middle {
  background: #0a0c10;
}
.panel-title {
  display: flex;
  align-items: baseline;
  gap: 12px;
  padding: 7px 14px;
  border-bottom: 1px solid var(--line);
  font-family: var(--mono);
  font-size: 11px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--dim);
}
.hint {
  letter-spacing: 0;
  text-transform: none;
  opacity: 0.75;
}
.scroll {
  min-height: 0;
  overflow-y: auto;
  padding: 12px;
}
.scroll.pad {
  padding: 14px;
}
.scroll.chat {
  padding: 0;
  overflow: hidden;
}
.grip {
  grid-column: 1 / -1;
  cursor: row-resize;
  background: var(--line);
  touch-action: none;
}
.grip:hover {
  background: var(--accent);
}
.dock {
  grid-column: 1 / -1;
}

.hero {
  margin-bottom: 12px;
}
h1 {
  margin: 0 0 4px;
  font-family: var(--hand);
  font-weight: 400;
  font-size: 23px;
  line-height: 1.1;
}
.hero .meta {
  margin: 0 0 8px;
}
.segments {
  display: flex;
  gap: 3px;
  height: 7px;
  margin-bottom: 10px;
}
.segments span {
  border-radius: 3px;
  background: var(--line);
}
.segments .ai {
  background: #6a3566;
}
.segments .recorded {
  background: var(--good);
}
.wide {
  width: 100%;
  justify-content: center;
  padding: 9px 14px;
}
.music {
  margin: 10px 0 0 !important;
  display: flex;
  gap: 10px;
  align-items: baseline;
}
.link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  font: inherit;
  cursor: pointer;
  text-decoration: underline;
}
.shape {
  display: inline-flex;
  margin: 0 10px;
  border: 1px solid var(--line);
  border-radius: 7px;
  overflow: hidden;
  vertical-align: middle;
}
.shape button {
  padding: 2px 9px;
  border: 0;
  background: transparent;
  color: var(--dim);
  font: inherit;
  letter-spacing: 0;
  cursor: pointer;
}
.shape button.on {
  background: rgba(255, 107, 237, 0.16);
  color: var(--accent);
}
.settings {
  margin-top: 10px;
  font-size: 13px;
}
.settings summary {
  cursor: pointer;
  color: var(--dim);
}
.settings[open] {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: 10px;
}
.settings label,
.says {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.settings label > span,
.says > span {
  font-weight: 700;
}
.settings em {
  font-family: var(--mono);
  font-size: 11px;
  font-style: normal;
  font-weight: 400;
  color: var(--dim);
}
.settings select {
  width: 100%;
  padding: 6px 9px;
  border: 1.5px solid var(--line);
  border-radius: 8px;
  background: var(--ground);
}
.settings em.over {
  color: var(--rec);
}
.thumb {
  display: block;
  width: 100%;
  border-radius: 8px;
  border: 1px solid var(--line);
}
.settings input:not([type]) {
  width: 100%;
  min-width: 0;
  padding: 6px 9px;
  border: 1.5px solid var(--line);
  border-radius: 8px;
  background: var(--ground);
}
.settings .check {
  flex-direction: row;
  align-items: center;
  gap: 7px;
}
.say {
  display: grid;
  grid-template-columns: 1fr 1.3fr auto;
  gap: 6px;
  align-items: center;
}
.say b {
  font-family: var(--mono);
  font-weight: 400;
  overflow: hidden;
  text-overflow: ellipsis;
}
.advice {
  margin-top: 10px;
  padding: 8px 10px;
  border: 1px solid #5a4a1e;
  border-radius: 10px;
  background: #2a2412;
  font-size: 13px;
  color: #f0dca0;
}
.advice summary {
  cursor: pointer;
  font-weight: 700;
}
.advice ul {
  margin: 8px 0 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  line-height: 1.4;
}

.tabs {
  display: flex;
  gap: 2px;
  padding: 5px 8px 0;
  border-bottom: 1px solid var(--line);
}
.tab {
  position: relative;
  padding: 6px 13px;
  border: 1px solid transparent;
  border-bottom: 0;
  border-radius: 8px 8px 0 0;
  background: transparent;
  font-family: var(--mono);
  font-size: 11px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--dim);
  cursor: pointer;
}
.tab.on {
  border-color: var(--line);
  background: #0c0f13;
  color: var(--ink);
}
.dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-left: 8px;
  border-radius: 50%;
  background: var(--warn);
}
.dot.live {
  background: var(--accent);
  animation: pulse 1s ease-in-out infinite;
}
@keyframes pulse {
  50% {
    opacity: 0.3;
  }
}
fieldset {
  margin: 0;
  padding: 0;
  border: 0;
  min-width: 0;
}
fieldset:disabled {
  opacity: 0.45;
}
.lock {
  margin: 0 0 12px;
  padding: 10px 12px;
  border-radius: 10px;
  background: #3a2540;
  color: #ffc9f8;
  font-size: 13px;
}

.voice {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 16px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--line);
}
.head {
  margin: 0;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--good);
}
.said {
  margin: 0;
  font-weight: 700;
  line-height: 1.35;
}
.version {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 9px 11px;
  border: 1.5px solid var(--line);
  border-radius: 10px;
}
.version strong {
  flex-basis: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
}
.version.active {
  border-color: var(--ink);
}
.version.missing {
  opacity: 0.6;
}
.version .btn,
.row .btn {
  padding: 5px 10px;
  font-size: 13px;
}
.row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.used {
  color: var(--good);
}
.key {
  width: 10px;
  height: 10px;
  border-radius: 3px;
  display: inline-block;
}
.key.you {
  background: var(--good);
}
.key.ai {
  background: var(--accent);
}

.rendered {
  position: fixed;
  inset: 0;
  z-index: 8;
  display: grid;
  place-items: center;
  background: rgba(6, 8, 11, 0.8);
  backdrop-filter: blur(4px);
}
.sheet {
  width: min(1100px, 92vw);
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--panel);
  overflow: hidden;
}
.sheet-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
}
.sheet video {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  background: #000;
}
.idea {
  width: min(620px, 92vw);
  padding: 22px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.idea h2 {
  margin: 0;
  font-family: var(--hand);
  font-weight: 400;
  font-size: 28px;
}
.idea p {
  margin: 0;
  line-height: 1.5;
}
.idea textarea,
.idea input {
  width: 100%;
  padding: 10px 12px;
  border: 1.5px solid var(--line);
  border-radius: 10px;
  background: var(--ground);
  line-height: 1.45;
}
.idea textarea:focus,
.idea input:focus {
  outline: none;
  border-color: var(--accent);
}
.idea label {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.end {
  justify-content: flex-end;
}
.stale {
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--warn);
  color: #201a05;
  font-family: var(--mono);
  font-size: 12px;
  font-weight: 600;
}
.warnings {
  margin: 0;
  padding: 10px 14px 12px 30px;
  color: var(--warn);
  font-size: 13px;
}
</style>
