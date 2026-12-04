import type { SceneData } from "./domain/Draft.ts";
import type { MadeAs } from "./domain/Editor.ts";
import type { RunLevel, VideoStyle } from "./domain/State.ts";

// A request the app sends to the agent for you, as if you had typed it into the chat.
export interface Seed {
  id: number;
  text: string;
  level: RunLevel;
  // Starts a new conversation. A request that stands on its own does not need the old one, and
  // every run of a long conversation pays to read all of it again.
  fresh?: boolean;
  // What you type or pick after it runs at this level too: the chat's level select changes to it.
  keepsLevel?: boolean;
}

export interface SceneAction {
  label: string;
  title: string;
  // Whether the action makes sense for this scene.
  fits: (scene: SceneData) => boolean;
  // Only worth a click while the check or the critic says something about the scene.
  needsNotes?: boolean;
  request: (scene: number) => string;
}

const always = () => true;

// One click on a scene: each sends a fixed request about that scene and nothing else.
export const SCENE_ACTIONS: ReadonlyArray<SceneAction> = [
  {
    label: "Rewrite",
    title: "Say the same thing in better words",
    fits: always,
    request: (scene) =>
      `Rewrite what is said in scene ${scene} so it sounds like the rest of the video: one idea, short words, the way I would say it out loud. Keep the meaning and change nothing else.`,
  },
  {
    label: "Shorten",
    title: "Cut this scene down",
    fits: always,
    request: (scene) =>
      `Make scene ${scene} shorter: fewer words said, and less on screen if it is crowded. Keep the one point it makes and change no other scene.`,
  },
  {
    label: "Find a source",
    title: "Replace this card with a screenshot of the real thing",
    fits: (scene) => scene.type === "statement" || scene.type === "keyword",
    request: (scene) =>
      `Scene ${scene} makes a claim on a typed card. Find the real source for it (release notes, docs, pull request), capture a screenshot into this video's shots folder and turn the scene into a shot with the right line in focus. If there is no source, say so and leave the scene.`,
  },
  {
    label: "Fix problems",
    title: "Fix what the check says about this scene",
    fits: always,
    needsNotes: true,
    request: (scene) =>
      `Fix what the check and the critic say about scene ${scene}. Split the scene if a limit is in the way; do not change scenes that have no problem.`,
  },
];

export const reviewRequest =
  "Review how this video looks. Use the review-video skill. Do not change anything yet: list what you would fix, most important first, and wait for me to say which ones.";

// The ways a video can teach. The owner picks one in the New video dialog.
export const STYLES: ReadonlyArray<{
  readonly value: VideoStyle;
  readonly label: string;
  readonly hint: string;
}> = [
  {
    value: "explainer",
    label: "Explainer",
    hint: "LearnVue style: fast, on real pages and demos, one to three minutes",
  },
  {
    value: "tutorial",
    label: "Tutorial",
    hint: "Matt Pocock style: one small example built step by step, three to five minutes",
  },
  {
    value: "report",
    label: "Report",
    hint: "Fireship style: a news story told fast, a new picture every few seconds, three to six minutes",
  },
];

// What is made of the video. The owner picks one in the New video dialog and in the settings.
export const FORMATS: ReadonlyArray<{
  readonly value: MadeAs;
  readonly label: string;
  readonly hint: string;
}> = [
  {
    value: "both",
    label: "Video and Shorts",
    hint: "The wide video, with Shorts cut from its parts",
  },
  { value: "full", label: "Full video only", hint: "16:9, no Shorts" },
  { value: "short", label: "Short only", hint: "9:16, under a minute, no wide video" },
];

// Added to the first request of a new video that is not made both ways.
export const formatNote = (format: MadeAs) =>
  format === "short"
    ? '\n\nThis video is made only as a vertical Short: keep "format": "short" in the script. Write one part of 3 to 5 scenes, under a minute: one hook sentence, the one thing, the result.'
    : format === "full"
      ? '\n\nThis video is made only as a full 16:9 video, never as a Short: keep "format": "full" in the script.'
      : "";

export const draftRequest = (idea: string, style: VideoStyle) =>
  `Draft a new video from this idea, in the ${style} style. Use the new-video skill in draft mode: pick the storyline you would recommend and write the whole script now, without stopping for my pick. Set "style": "${style}" at the top of the script.\n\n${idea}`;

// The video the owner picked as the model, added to the first request of a new video.
export const referenceNote = (
  video: { readonly id: string; readonly title: string; readonly channel: string } | undefined,
) =>
  video === undefined
    ? ""
    : `\n\nReference video: https://www.youtube.com/watch?v=${video.id} ("${video.title}" by ${video.channel}). I picked it as the model for how this video is made. Follow the section "With a reference video" of the new-video skill: measure it first with \`pnpm video <this video> reference <that address>\`, then match its format. Never copy its words or its pictures.`;

export const articleRequest = (url: string, note: string) =>
  `Make a short video that shares what this article teaches: ${url}\n\nUse the new-video skill, section "From an article": read the whole article, capture its headline and the passages you point at, and write the full script now without stopping for my pick.${note ? `\n\nWhat I want from it: ${note}` : ""}`;

export const firstVersionRequest =
  "Turn this draft into the first version, the way the new-video skill says for the kind of draft this is: replace every SOURCE NEEDED and PROOF NEEDED card with the real thing if there are any, run the check until it passes, then look at your own work as the skill's step 6 says (build the stills, look at every frame, fix, at most three rounds), and then make the AI voice with generate_voice. Report each stage with report_stage, and finish with stage done.";

export const otherAngleRequest =
  "Try another angle. Tell me in two lines each the two storylines you did not pick for this draft, and wait for me to choose one. Do not change the script yet.";

const brainstormTurn =
  'Use the new-video skill, section "Brainstorm mode": give me the idea in one sentence, the rough story with what each part shows, the opening line, and then ask me one question at a time with numbered answers and your recommendation. Do not write the script yet.';

export const brainstormRequest = (idea: string, style: VideoStyle) =>
  `Let's brainstorm a new video from this idea, in the ${style} style. ${brainstormTurn}\n\n${idea}`;

export const articleBrainstormRequest = (url: string, note: string) =>
  `Let's brainstorm a short video that shares what this article teaches: ${url}\n\nIt is an article recap (section "From an article" decides its shape), so read the whole article first. ${brainstormTurn}${note ? `\n\nWhat I want from it: ${note}` : ""}`;

export const draftFromBriefRequest = (style: VideoStyle) =>
  `Go: draft the video from our brainstorm. Use the new-video skill, section "Draft from the brief": save the brief as brief.md in this video's folder, then write the whole script from it now. Set "style": "${style}" at the top of the script, and keep its "format" if it has one.`;
