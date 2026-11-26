import { describe, expect, it } from "vite-plus/test";

import { story } from "../test/story";
import {
  articleRequest,
  draftRequest,
  firstVersionRequest,
  otherAngleRequest,
  reviewRequest,
  SCENE_ACTIONS,
} from "./aiRequests";
import {
  Drafting,
  type DraftingCommand,
  type DraftingModel,
  type DraftingProps,
} from "./Drafting.program";

const props: DraftingProps = { name: "vapor", selectedScene: 2 };
const showChat: DraftingCommand = { _tag: "ShowChat" };
const remember = (name: string, waiting: boolean): DraftingCommand => ({
  _tag: "RememberDraft",
  name,
  waiting,
});
const readDraft = (name: string): DraftingCommand => ({ _tag: "ReadDraft", name });

const start = story(Drafting, props).model;
const drafting = (model: Partial<DraftingModel> = {}) =>
  story(Drafting, props).given({ ...start, ...model });
const writingDraft: Partial<DraftingModel> = { stage: { stage: "draft" }, agentWorking: true };

describe("the New video dialog", () => {
  it("opens, keeps what you typed when it closes, and opens with it again", () => {
    const dialog = story(Drafting, props)
      .send({ _tag: "ClickedNewVideo" })
      .send({ _tag: "TypedIdea", text: "Vapor mode" })
      .send({ _tag: "TypedName", text: "vapor" })
      .send({ _tag: "ClosedDialog" });
    expect(dialog.model).toMatchObject({ creating: false, idea: "Vapor mode", newName: "vapor" });

    dialog.send({ _tag: "ClickedNewVideo" });
    expect(dialog.model).toMatchObject({ creating: true, idea: "Vapor mode" });
  });

  it("creates the video from the idea, named after it", () => {
    const dialog = drafting({ creating: true, idea: "  Vue 3.6 ships Vapor mode. Why?  " }).send({
      _tag: "SubmittedIdea",
    });
    expect(dialog.pending).toEqual([
      {
        _tag: "CreateVideo",
        name: "Vue-3.6-ships-Vapor",
        title: "Vue 3.6 ships Vapor mode",
        idea: "Vue 3.6 ships Vapor mode. Why?",
      },
    ]);
    expect(dialog.model.creating).toBe(true);
  });

  it("creates nothing from an empty idea", () => {
    const dialog = drafting({ creating: true, idea: "   " }).send({ _tag: "SubmittedIdea" });
    expect(dialog.pending).toEqual([]);
  });
});

describe("a new video", () => {
  it("closes the dialog, opens the chat, then asks the agent for a draft", () => {
    const video = drafting({ creating: true, idea: "Vapor mode", newName: "vapor" }).send({
      _tag: "CreatedVideo",
      idea: "Vapor mode",
    });
    expect(video.model).toMatchObject({ creating: false, idea: "", newName: "" });
    expect(video.model.seed).toBeUndefined();

    video.resolve(
      { _tag: "ShowNewVideo", idea: "Vapor mode" },
      { _tag: "ShowedNewVideo", idea: "Vapor mode" },
    );
    expect(video.model.stage).toEqual({ stage: "draft" });
    expect(video.model.seed).toEqual({ id: 1, text: draftRequest("Vapor mode"), level: "edit" });
  });

  it("asks for a video about an article when the idea is a link", () => {
    const video = drafting().send({
      _tag: "ShowedNewVideo",
      idea: "https://example.com/a-post only the numbers",
    });
    expect(video.model.seed?.text).toBe(
      articleRequest("https://example.com/a-post", "only the numbers"),
    );
  });
});

describe("requests to the agent", () => {
  it("asks for a review in a fresh conversation and opens the chat", () => {
    const chat = drafting().send({ _tag: "ClickedReview" });
    expect(chat.model.seed).toEqual({ id: 1, text: reviewRequest, level: "look", fresh: true });
    expect(chat.pending).toEqual([showChat]);
  });

  it("asks about the selected scene, counted from one", () => {
    const action = SCENE_ACTIONS[0]!;
    const chat = drafting().send({ _tag: "ClickedSceneAction", action });
    expect(chat.model.seed).toEqual({ id: 1, text: action.request(3), level: "edit", fresh: true });
    expect(chat.pending).toEqual([showChat]);
  });

  it("gives every request a new id, so the chat sends the same one twice", () => {
    const chat = drafting().send({ _tag: "ClickedReview" }).send({ _tag: "ClickedReview" });
    expect(chat.model.seed?.id).toBe(2);
  });
});

describe("a draft that waits for your decision", () => {
  it("waits once the agent has written it, and is remembered for the video", () => {
    const draft = drafting(writingDraft).send({ _tag: "SettledAgent" });
    expect(draft.model).toMatchObject({ waiting: true, agentWorking: false, stage: undefined });
    expect(draft.pending).toEqual([remember("vapor", true)]);
  });

  it("does not wait after a run that was not writing a draft", () => {
    const draft = drafting({ stage: { stage: "sources" }, agentWorking: true }).send({
      _tag: "SettledAgent",
    });
    expect(draft.model).toMatchObject({ waiting: false, stage: undefined });
    expect(draft.pending).toEqual([]);
  });

  it("becomes the first version on your click, and is forgotten", () => {
    const draft = drafting({ waiting: true }).send({ _tag: "ClickedFirstVersion" });
    expect(draft.model).toMatchObject({ waiting: false, stage: { stage: "sources" } });
    expect(draft.model.seed).toEqual({
      id: 1,
      text: firstVersionRequest,
      level: "spend",
      fresh: true,
    });
    expect(draft.pending).toEqual([remember("vapor", false), showChat]);
  });

  it("keeps waiting while you ask for another angle", () => {
    const draft = drafting({ waiting: true }).send({ _tag: "ClickedAnotherAngle" });
    expect(draft.model.waiting).toBe(true);
    expect(draft.model.seed).toEqual({ id: 1, text: otherAngleRequest, level: "look" });
    expect(draft.pending).toEqual([showChat]);
  });

  it("is read again when another video opens", () => {
    const draft = drafting({ waiting: true }).send({ _tag: "OpenedVideo", name: "other" });
    expect(draft.model.waiting).toBe(false);
    expect(draft.pending).toEqual([readDraft("other")]);

    draft
      .withProps({ ...props, name: "other" })
      .resolve(readDraft("other"), { _tag: "FoundDraft", name: "other", waiting: true });
    expect(draft.model.waiting).toBe(true);
  });

  it("reads only the newest video when you switch quickly", () => {
    const draft = drafting()
      .send({ _tag: "OpenedVideo", name: "first" })
      .send({ _tag: "OpenedVideo", name: "vapor" });
    expect(draft.interrupted).toEqual([readDraft("first")]);
    expect(draft.pending).toEqual([readDraft("vapor")]);
  });

  it("ignores an answer about a video that is no longer open", () => {
    const draft = drafting().send({ _tag: "FoundDraft", name: "other", waiting: true });
    expect(draft.model.waiting).toBe(false);
  });
});

describe("the stage the agent reports", () => {
  it("shows the stage and its note, and hides it when the agent is done", () => {
    const stage = drafting().send({ _tag: "ReportedStage", stage: "voice", note: "part 2" });
    expect(stage.model.stage).toEqual({ stage: "voice", note: "part 2" });

    stage.send({ _tag: "ReportedStage", stage: "done" });
    expect(stage.model.stage).toBeUndefined();
  });

  it("marks the agent as working while a run goes", () => {
    expect(drafting().send({ _tag: "StartedAgent" }).model.agentWorking).toBe(true);
  });
});
