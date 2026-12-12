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
  level?: "look";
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
    label: "Visual ideas",
    level: "look",
    title: "Suggest visual alternatives without editing",
    fits: always,
    request: (scene) =>
      `Explore different ways to visualize scene ${scene}. Read its intent and narration. Explain how each option would look and move using Sketchcast tools. Wait for my choice before editing.`,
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
    hint: "Explain a concept or answer a question",
  },
  {
    value: "tutorial",
    label: "Tutorial",
    hint: "Teach the viewer how to do something",
  },
  {
    value: "report",
    label: "Report",
    hint: "Explore an event or a development",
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
    ? '\n\nKeep "format": "short" for a vertical Short under a minute.'
    : format === "full"
      ? '\n\nThis video is made only as a full 16:9 video, never as a Short: keep "format": "full" in the script.'
      : "";

const draft =
  "Report stage draft with report_stage and write the full script now. Mark missing assets with SOURCE NEEDED or PROOF NEEDED cards. Leave voice generation for the first version.";

export const draftRequest = (idea: string, style: VideoStyle) =>
  `Create an original storyboard from this idea. ${draft} Set "style": "${style}".\n\n${idea}`;

export const referenceNote = (
  video: { readonly id: string; readonly title: string; readonly channel: string } | undefined,
) =>
  video === undefined
    ? ""
    : `\n\nReference video: https://www.youtube.com/watch?v=${video.id} ("${video.title}" by ${video.channel}). Use it only as background on the topic.`;

const article = (url: string, note: string) =>
  `Read the full article at ${url} and credit its author in the video. Keep its URL in "source".${note ? `\n\nWhat I want from it: ${note}` : ""}`;

export const articleRequest = (url: string, note: string, style: VideoStyle) =>
  draftRequest(article(url, note), style);

export const firstVersionRequest =
  "Make the first version. Report progress with report_stage. At sources, resolve any SOURCE NEEDED or PROOF NEEDED cards with verified material and flag anything unavailable. Check the script and inspect the stills for visual problems. Report voice, call generate_voice, then report done.";

export const otherAngleRequest =
  "Suggest a different way to tell this story and explain what it would show. Wait for my feedback before changing the script.";

const brainstormTurn =
  "Explore an original storyboard with me. Ask about any decisions that would help shape the video. Do not write the script yet.";

export const brainstormRequest = (idea: string, style: VideoStyle) =>
  `Let's brainstorm a new ${style} video. ${brainstormTurn}\n\n${idea}`;

export const articleBrainstormRequest = (url: string, note: string, style: VideoStyle) =>
  brainstormRequest(article(url, note), style);

export const draftFromBriefRequest = (style: VideoStyle) =>
  `Save our brainstorm as brief.md in this video's folder. Follow our decisions. ${draft} Set "style": "${style}" and preserve the chosen format.`;
