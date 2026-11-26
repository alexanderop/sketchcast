import type { RunLevel, SceneData } from "./types";

// A request the app sends to the agent for you, as if you had typed it into the chat.
export interface Seed {
  id: number;
  text: string;
  level: RunLevel;
  // Starts a new conversation. A request that stands on its own does not need the old one, and
  // every run of a long conversation pays to read all of it again.
  fresh?: boolean;
}

export interface SceneAction {
  label: string;
  title: string;
  // Whether the action makes sense for this scene.
  fits: (scene: SceneData) => boolean;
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
    request: (scene) =>
      `Fix what the check and the critic say about scene ${scene}. Split the scene if a limit is in the way; do not change scenes that have no problem.`,
  },
];

export const reviewRequest =
  "Review how this video looks. Use the review-video skill. Do not change anything yet: list what you would fix, most important first, and wait for me to say which ones.";

export const draftRequest = (idea: string) =>
  `Draft a new video from this idea. Use the new-video skill in draft mode: pick the storyline you would recommend and write the whole script now, without stopping for my pick.\n\n${idea}`;

export const articleRequest = (url: string, note: string) =>
  `Make a short video that shares what this article teaches: ${url}\n\nUse the new-video skill, section "From an article": read the whole article, capture its headline and the passages you point at, and write the full script now without stopping for my pick.${note ? `\n\nWhat I want from it: ${note}` : ""}`;

export const firstVersionRequest =
  "Turn this draft into the first version, the way the new-video skill says for the kind of draft this is: replace every SOURCE NEEDED card with the real thing if there are any, run the check until it passes, and then make the AI voice with generate_voice. Report each stage with report_stage, and finish with stage done.";

export const otherAngleRequest =
  "Try another angle. Tell me in two lines each the two storylines you did not pick for this draft, and wait for me to choose one. Do not change the script yet.";
