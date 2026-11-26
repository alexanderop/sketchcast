import { articleOf, namesOfIdea } from "./App.logic";
import {
  articleRequest,
  draftRequest,
  firstVersionRequest,
  otherAngleRequest,
  reviewRequest,
  type SceneAction,
  type Seed,
} from "./aiRequests";
import { defineProgram, type Step } from "./program/program";
import type { DraftStage, RunLevel } from "./types";

// Making a video with the agent: the New video dialog, the requests the editor sends to the chat
// for you, the stage the agent reports while it makes a video, and the draft that waits for your
// decision once the agent has written it. That a draft waits is remembered per video.

type MakingStage = Exclude<DraftStage, "done">;

export const STAGES: ReadonlyArray<{ readonly value: MakingStage; readonly label: string }> = [
  { value: "draft", label: "Draft" },
  { value: "sources", label: "Sources" },
  { value: "voice", label: "Voice" },
];

export interface DraftingModel {
  // The New video dialog is open. What you typed stays when it closes without a new video.
  readonly creating: boolean;
  readonly idea: string;
  readonly newName: string;
  // The stage of a new video while the agent is making it, as the agent reports it.
  readonly stage: { readonly stage: MakingStage; readonly note?: string | undefined } | undefined;
  // A draft waits for you to decide what comes next: the first version, or another angle.
  readonly waiting: boolean;
  readonly agentWorking: boolean;
  // The last request handed to the chat. A new id makes the chat send it.
  readonly seed: Seed | undefined;
}

export type DraftingMessage =
  | { readonly _tag: "ClickedNewVideo" }
  | { readonly _tag: "ClosedDialog" }
  | { readonly _tag: "TypedIdea"; readonly text: string }
  | { readonly _tag: "TypedName"; readonly text: string }
  | { readonly _tag: "SubmittedIdea" }
  | { readonly _tag: "CreatedVideo"; readonly idea: string }
  | { readonly _tag: "ShowedNewVideo"; readonly idea: string }
  | { readonly _tag: "ClickedReview" }
  | { readonly _tag: "ClickedSceneAction"; readonly action: SceneAction }
  | { readonly _tag: "ClickedFirstVersion" }
  | { readonly _tag: "ClickedAnotherAngle" }
  | { readonly _tag: "StartedAgent" }
  | { readonly _tag: "SettledAgent" }
  | {
      readonly _tag: "ReportedStage";
      readonly stage: DraftStage;
      readonly note?: string | undefined;
    }
  | { readonly _tag: "OpenedVideo"; readonly name: string }
  | { readonly _tag: "FoundDraft"; readonly name: string; readonly waiting: boolean };

export type DraftingCommand =
  | {
      readonly _tag: "CreateVideo";
      readonly name: string;
      readonly title: string;
      readonly idea: string;
    }
  // Selects the first scene and opens the chat, then answers once the new video is drawn.
  | { readonly _tag: "ShowNewVideo"; readonly idea: string }
  | { readonly _tag: "ShowChat" }
  | { readonly _tag: "RememberDraft"; readonly name: string; readonly waiting: boolean }
  | { readonly _tag: "ReadDraft"; readonly name: string };

export interface DraftingProps {
  // The open video.
  readonly name: string | undefined;
  readonly selectedScene: number;
}

type DraftingStep = Step<DraftingModel, DraftingCommand>;

const showChat: DraftingCommand = { _tag: "ShowChat" };

const seeded = (
  model: DraftingModel,
  text: string,
  level: RunLevel,
  fresh?: boolean,
): DraftingModel => ({
  ...model,
  seed: { id: (model.seed?.id ?? 0) + 1, text, level, ...(fresh ? { fresh } : {}) },
});

const ask = (
  model: DraftingModel,
  text: string,
  level: RunLevel,
  fresh?: boolean,
): DraftingStep => [seeded(model, text, level, fresh), showChat];

const requestOfIdea = (idea: string) => {
  const article = articleOf(idea);
  return article ? articleRequest(article.url, article.note) : draftRequest(idea);
};

export const Drafting = defineProgram<
  DraftingModel,
  DraftingMessage,
  DraftingCommand,
  DraftingProps
>({
  init: () => ({
    creating: false,
    idea: "",
    newName: "",
    stage: undefined,
    waiting: false,
    agentWorking: false,
    seed: undefined,
  }),
  latestOnly: ["ReadDraft"],
  update: (model, message, props) => {
    switch (message._tag) {
      case "ClickedNewVideo":
        return [{ ...model, creating: true }];
      case "ClosedDialog":
        return [{ ...model, creating: false }];
      case "TypedIdea":
        return [{ ...model, idea: message.text }];
      case "TypedName":
        return [{ ...model, newName: message.text }];
      case "SubmittedIdea": {
        const idea = model.idea.trim();
        if (!idea) return [model];
        return [model, { _tag: "CreateVideo", ...namesOfIdea(idea, model.newName), idea }];
      }
      case "CreatedVideo":
        return [
          { ...model, creating: false, idea: "", newName: "" },
          { _tag: "ShowNewVideo", idea: message.idea },
        ];
      case "ShowedNewVideo":
        return [
          seeded({ ...model, stage: { stage: "draft" } }, requestOfIdea(message.idea), "edit"),
        ];
      case "ClickedReview":
        return ask(model, reviewRequest, "look", true);
      case "ClickedSceneAction":
        return ask(model, message.action.request(props.selectedScene + 1), "edit", true);
      case "ClickedFirstVersion": {
        const [next, ...commands] = ask(
          { ...model, waiting: false, stage: { stage: "sources" } },
          firstVersionRequest,
          "spend",
          true,
        );
        return props.name
          ? [next, { _tag: "RememberDraft", name: props.name, waiting: false }, ...commands]
          : [next, ...commands];
      }
      case "ClickedAnotherAngle":
        return ask(model, otherAngleRequest, "look");
      case "StartedAgent":
        return [{ ...model, agentWorking: true }];
      case "SettledAgent": {
        const settled = { ...model, agentWorking: false, stage: undefined };
        // A draft that was being written now waits for your decision.
        return model.stage?.stage === "draft" && props.name
          ? [
              { ...settled, waiting: true },
              { _tag: "RememberDraft", name: props.name, waiting: true },
            ]
          : [settled];
      }
      case "ReportedStage":
        return [
          {
            ...model,
            stage:
              message.stage === "done" ? undefined : { stage: message.stage, note: message.note },
          },
        ];
      case "OpenedVideo":
        return [
          { ...model, waiting: false },
          { _tag: "ReadDraft", name: message.name },
        ];
      case "FoundDraft":
        return message.name === props.name ? [{ ...model, waiting: message.waiting }] : [model];
    }
  },
});
