// The outline in the states worth looking at, for /__workbench/Outline/<case> and the tests.
import { Case } from "@effect/ui/testing";

import type { SceneData } from "./domain/Draft.ts";
import type { Note, PartView } from "./domain/Editor.ts";
import type { LineState, VideoState } from "./domain/State.ts";
import { OutlineMessage, type OutlineProps } from "./Outline.def.ts";
import { Outline } from "./Outline.ts";

const intro: ReadonlyArray<SceneData> = [
  { type: "statement", text: "Signals are back", say: "Signals are back in Vue." },
  {
    type: "code",
    code: "const count = ref(0)\ncount.value++",
    focus: [2],
    say: "A ref is a signal.",
  },
  { type: "keyword", text: "shallowRef", say: "Meet shallowRef." },
];
const outro: ReadonlyArray<SceneData> = [
  {
    type: "sketch",
    rows: [
      [
        { id: "a", text: "State" },
        { id: "b", text: "View", box: true },
      ],
    ],
    steps: [
      { say: "State goes in.", show: ["a"] },
      { say: "The view comes out.", show: ["b"] },
    ],
  },
  { type: "statement", text: "Use it", say: "That's my take." },
];

const lineOf = (index: number, part: number, scene: number, say: string): LineState => ({
  index,
  part,
  scene,
  say,
  source: index % 3 === 0 ? "recorded" : index % 3 === 1 ? "ai" : "none",
  seconds: 3,
  start: index * 3,
  hasAi: index % 3 !== 2,
  hasRecorded: index % 3 === 0,
});

const sentences = (scene: SceneData) =>
  scene.steps ? scene.steps.map((step) => step.say) : [scene.say ?? ""];

interface Options {
  readonly selected?: number;
  readonly busy?: boolean;
  readonly playingPart?: number;
  readonly notes?: ReadonlyArray<ReadonlyArray<Note>>;
  // Adds a third part with no scenes.
  readonly empty?: boolean;
  // Only the first part.
  readonly single?: boolean;
}

export const outlineProps = (options: Options): OutlineProps => {
  const drafts = [
    { name: "Intro", scenes: intro },
    ...(options.single === true ? [] : [{ name: "Outro", scenes: outro }]),
    ...(options.empty === true ? [{ name: "Extra", scenes: [] }] : []),
  ];
  const lines: Array<LineState> = [];
  let first = 0;
  let count = 0;
  const parts: Array<PartView> = drafts.map((draft, index) => {
    const own = draft.scenes.flatMap((scene, s) =>
      sentences(scene).map((say) => lineOf(count++, index, first + s, say)),
    );
    lines.push(...own);
    const part: PartView = {
      index,
      name: draft.name,
      first,
      scenes: draft.scenes,
      lines: own,
      recorded: own.filter((line) => line.source === "recorded").length,
      seconds: own.length * 3,
    };
    first += draft.scenes.length;
    return part;
  });
  const state = {
    name: "fixture",
    video: { title: "Fixture", parts: drafts },
    problems: [],
    advice: [],
    clips: [],
    shots: [],
    images: [],
    lines,
    scenes: [],
    total: lines.length * 3,
    stale: false,
    stills: 0,
    takes: [],
    undo: [],
    history: { undo: 0, redo: 0 },
    version: 1,
    starts: [],
    rendered: 0,
  } as unknown as VideoState;
  return {
    state,
    parts,
    ...(options.selected === undefined ? {} : { selected: options.selected }),
    busy: options.busy ?? false,
    agentWorking: false,
    playingPart: options.playingPart ?? -1,
    notes: options.notes ?? [],
  };
};

export const OutlineCases = Case.make(Outline, {
  selected: {
    props: outlineProps({
      selected: 1,
      notes: [[], [{ kind: "problem", text: "Too long" }], [{ kind: "tip", text: "Show it" }]],
    }),
  },
  empty: { props: outlineProps({ empty: true }) },
  adding: {
    props: outlineProps({ selected: 0 }),
    messages: [OutlineMessage.ClickedAddScene({ part: 0 })],
  },
  playing: { props: outlineProps({ playingPart: 0, busy: true }) },
  sceneMenu: {
    props: outlineProps({ selected: 1 }),
    messages: [OutlineMessage.RequestedOpenMenu({ target: "scene-1" })],
  },
  partMenu: {
    props: outlineProps({}),
    messages: [OutlineMessage.RequestedOpenMenu({ target: "part-1" })],
  },
});
