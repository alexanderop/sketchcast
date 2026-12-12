// Making a video with the agent. The Create job's answer opens the video and seeds the chat in
// one update. The phase of a draft is read from `draftPhases` when a video opens, so there is no
// read to race.
import { Subscription } from "@effect/ui";
import { Story } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  articleBrainstormRequest,
  articleRequest,
  brainstormRequest,
  draftFromBriefRequest,
  draftRequest,
  firstVersionRequest,
  formatNote,
  otherAngleRequest,
  reviewRequest,
  SCENE_ACTIONS,
} from "./aiRequests.ts";
import { FindReferences, RunJob } from "./Editor.commands.ts";
import {
  DraftPhase,
  EditorMessage,
  Job,
  type DraftingModel,
  type EditorModel,
} from "./Editor.def.ts";
import { closed, opened, props, stateOf, wrote } from "./Editor.fixtures.ts";
import { activeStage, canDraftFromBrief, storedPhase } from "./Editor.logic.ts";
import { EditorNoDeps } from "./Editor.ts";
import { Preference, WritePreference, writePreference } from "./services/Preferences.ts";

const vapor = stateOf("vapor");
const NONE = DraftPhase.None();
const WAITING = DraftPhase.Waiting();
const brainstorm = (answered: boolean, style: "explainer" | "tutorial" = "explainer") =>
  DraftPhase.Brainstorm({ style, answered });
const remember = (name: string, phase: DraftPhase) =>
  WritePreference.make({ key: Preference.draftPhase(name).key, value: storedPhase(phase) ?? null });
const showChat = writePreference(Preference.tab, "chat");

const start = (model: EditorModel) =>
  Effect.gen(function* () {
    const s = yield* Story.make(EditorNoDeps, props);
    return s.given(model, { videos: ["vapor"], summaries: [] });
  });

// The open video, with scene 3 selected.
const drafting = (fields: Partial<DraftingModel> = {}, patch: Partial<EditorModel> = {}) =>
  start(opened(vapor, { selectedScene: 2, drafting: { ...closed.drafting, ...fields }, ...patch }));

// No video open yet, with the dialog open, as for a new video.
const dialog = (fields: Partial<DraftingModel> = {}, patch: Partial<EditorModel> = {}) =>
  start({ ...closed, drafting: { ...closed.drafting, creating: true, ...fields }, ...patch });

const create = (name: string, title: string, idea: string) =>
  RunJob.make({ name: "", job: Job.Create({ name, title, idea }) });

const created = (state = vapor) => EditorMessage.SucceededRunJob({ result: { state } });

const writingDraft: Partial<DraftingModel> = { stage: { stage: "draft" }, agentWorking: true };

describe("the New video dialog", () => {
  it.effect("opens, keeps what you typed when it closes, and opens with it again", () =>
    Effect.gen(function* () {
      const s = (yield* drafting())
        .send(EditorMessage.RequestedNewVideo())
        .send(EditorMessage.TypedIdea({ text: "Vapor mode" }))
        .send(EditorMessage.TypedName({ text: "vapor" }))
        .send(EditorMessage.ClosedDialog());
      assert.deepInclude(s.model.drafting, {
        creating: false,
        idea: "Vapor mode",
        newName: "vapor",
      });

      s.send(EditorMessage.RequestedNewVideo());
      assert.deepInclude(s.model.drafting, { creating: true, idea: "Vapor mode" });
    }),
  );

  it.effect("creates the video from the idea, named after it", () =>
    Effect.gen(function* () {
      const s = (yield* dialog({ idea: "  Vue 3.6 ships Vapor mode. Why?  " })).send(
        EditorMessage.SubmittedIdea(),
      );
      s.expectExact(
        create("Vue-3.6-ships-Vapor", "Vue 3.6 ships Vapor mode", "Vue 3.6 ships Vapor mode. Why?"),
      );
      assert.isTrue(s.model.drafting.creating);

      // A video that could not be made leaves the dialog open, with what you typed.
      s.resolve(RunJob, EditorMessage.FailedRunJob({ message: "It exists" }));
      assert.isTrue(s.model.drafting.creating);
      assert.strictEqual(s.model.notices[0]?.notice.title, "Could not create the video");
    }),
  );

  it.effect("creates nothing from an empty idea", () =>
    Effect.gen(function* () {
      const s = (yield* dialog({ idea: "   " })).send(EditorMessage.SubmittedIdea());
      s.expectNone();
    }),
  );
});

describe("a new video", () => {
  it.effect(
    "closes the dialog, opens the video and the chat, then asks the agent for a draft",
    () =>
      Effect.gen(function* () {
        const s = (yield* dialog({ idea: "Vapor mode", newName: "vapor" }, { selectedScene: 3 }))
          .send(EditorMessage.SubmittedIdea())
          .resolve(RunJob, created());
        assert.strictEqual(s.model.state, vapor);
        assert.deepInclude(s.model.drafting, { creating: false, idea: "", newName: "" });
        assert.strictEqual(s.model.tab, "chat");
        assert.strictEqual(s.model.selectedScene, 0);
        assert.deepStrictEqual(s.model.drafting.stage, { stage: "draft" });
        assert.deepStrictEqual(s.model.drafting.seed, {
          id: 1,
          text: draftRequest("Vapor mode", "explainer"),
          level: "edit",
        });
        wrote(s);
      }),
  );

  it.effect(
    "asks for a tutorial when that style was picked, and keeps the pick for the next video",
    () =>
      Effect.gen(function* () {
        const s = (yield* dialog({ idea: "Vapor mode" }))
          .send(EditorMessage.PickedStyle({ style: "tutorial" }))
          .send(EditorMessage.SubmittedIdea())
          .resolve(RunJob, created());
        assert.strictEqual(s.model.drafting.seed?.text, draftRequest("Vapor mode", "tutorial"));
        assert.strictEqual(s.model.drafting.style, "tutorial");
        wrote(s);
      }),
  );

  it.effect("makes a Short only when that was picked, and tells the agent", () =>
    Effect.gen(function* () {
      const s = (yield* dialog({ idea: "Vapor mode", newName: "vapor" })).send(
        EditorMessage.PickedFormat({ format: "short" }),
      );
      s.send(EditorMessage.SubmittedIdea()).expectExact(
        RunJob.make({
          name: "",
          job: Job.Create({
            name: "vapor",
            title: "Vapor mode",
            format: "short",
            idea: "Vapor mode",
          }),
        }),
      );
      const done = s.resolve(RunJob, created());
      assert.strictEqual(
        done.model.drafting.seed?.text,
        draftRequest("Vapor mode", "explainer") + formatNote("short"),
      );
      assert.strictEqual(done.model.drafting.format, "short");
      wrote(done);
    }),
  );

  it.effect("asks for a video about an article when the idea is a link", () =>
    Effect.gen(function* () {
      const idea = "https://example.com/a-post only the numbers";
      const s = (yield* dialog({ idea }))
        .send(EditorMessage.SubmittedIdea())
        .resolve(RunJob, created());
      assert.strictEqual(
        s.model.drafting.seed?.text,
        articleRequest("https://example.com/a-post", "only the numbers", "explainer"),
      );
      wrote(s);
    }),
  );
});

describe("reference videos", () => {
  const found = [
    {
      id: "aaaaaaaaaaa",
      title: "Vapor Mode is the Future",
      channel: "Sample Channel",
      seconds: 249,
      views: 30104,
    },
    {
      id: "bbbbbbbbbbb",
      title: "Vapor: The Future Of Vue",
      channel: "Theo",
      seconds: 620,
      views: 137065,
    },
  ];

  it.effect("looks for videos that match the idea, and shows why when the search fails", () =>
    Effect.gen(function* () {
      const s = (yield* dialog({ idea: "  Vapor mode  " })).send(
        EditorMessage.ClickedFindReferences(),
      );
      assert.isTrue(s.model.drafting.finding);
      s.expectExact(FindReferences.make({ idea: "Vapor mode" }));
      s.resolve(FindReferences, EditorMessage.SucceededFindReferences({ videos: found }));
      assert.deepInclude(s.model.drafting, { finding: false, references: found });

      s.send(EditorMessage.ClickedFindReferences()).resolve(
        FindReferences,
        EditorMessage.FailedFindReferences({ message: "yt-dlp is not installed" }),
      );
      assert.deepInclude(s.model.drafting, {
        finding: false,
        references: [],
        findFailed: "yt-dlp is not installed",
      });
    }),
  );

  it.effect("does not search for an empty idea", () =>
    Effect.gen(function* () {
      const s = (yield* dialog({ idea: "   " })).send(EditorMessage.ClickedFindReferences());
      assert.isFalse(s.model.drafting.finding);
      s.expectNone();
    }),
  );

  it.effect("plays one in the dialog and picks one, and a second press takes it back", () =>
    Effect.gen(function* () {
      const s = (yield* dialog({ idea: "Vapor mode", references: found }))
        .send(EditorMessage.ClickedWatchReference({ id: "aaaaaaaaaaa" }))
        .send(EditorMessage.PickedReference({ id: "bbbbbbbbbbb" }));
      assert.deepInclude(s.model.drafting, { watching: "aaaaaaaaaaa", reference: "bbbbbbbbbbb" });
      s.send(EditorMessage.ClickedWatchReference({ id: "aaaaaaaaaaa" })).send(
        EditorMessage.PickedReference({ id: "bbbbbbbbbbb" }),
      );
      assert.deepInclude(s.model.drafting, { watching: null, reference: null });
      s.expectNone();
    }),
  );

  it.effect("passes the selected video as topic context", () =>
    Effect.gen(function* () {
      const s = (yield* dialog({
        idea: "Vapor mode",
        newName: "vapor",
        references: found,
        reference: "bbbbbbbbbbb",
      }))
        .send(EditorMessage.SubmittedIdea())
        .resolve(RunJob, created());
      const text = s.model.drafting.seed?.text ?? "";
      assert.isTrue(text.startsWith(draftRequest("Vapor mode", "explainer")));
      assert.include(text, "Reference video: https://www.youtube.com/watch?v=bbbbbbbbbbb");
      assert.include(text, '"Vapor: The Future Of Vue" by Theo');
      assert.include(text, "only as background on the topic");
      wrote(s);
    }),
  );
});

describe("requests to the agent", () => {
  it.effect("asks for a review in a fresh conversation and opens the chat", () =>
    Effect.gen(function* () {
      const s = (yield* drafting()).send(EditorMessage.ClickedReview());
      assert.deepStrictEqual(s.model.drafting.seed, {
        id: 1,
        text: reviewRequest,
        level: "look",
        fresh: true,
      });
      assert.strictEqual(s.model.tab, "chat");
      s.expectExact(showChat);
      wrote(s);
    }),
  );

  it.effect("asks about the selected scene, counted from one", () =>
    Effect.gen(function* () {
      const action = SCENE_ACTIONS[0]!;
      const s = (yield* drafting()).send(EditorMessage.ClickedSceneAction({ label: action.label }));
      assert.deepStrictEqual(s.model.drafting.seed, {
        id: 1,
        text: action.request(3),
        level: "edit",
        fresh: true,
      });
      s.expectExact(showChat);
      wrote(s);
    }),
  );

  it.effect("asks about the scene a right-click chose", () =>
    Effect.gen(function* () {
      const action = SCENE_ACTIONS[1]!;
      const s = (yield* drafting()).send(
        EditorMessage.ChoseOutlineMenu({ does: { _tag: "Ask", scene: 0, action: action.label } }),
      );
      assert.strictEqual(s.model.selectedScene, 0);
      assert.strictEqual(s.model.drafting.seed?.text, action.request(1));
      wrote(s);
    }),
  );

  it.effect("gives every request a new id, so the chat sends the same one twice", () =>
    Effect.gen(function* () {
      const s = wrote((yield* drafting()).send(EditorMessage.ClickedReview())).send(
        EditorMessage.ClickedReview(),
      );
      assert.strictEqual(s.model.drafting.seed?.id, 2);
    }),
  );

  it.effect("makes the voice when the agent changed the script on its own", () =>
    Effect.gen(function* () {
      const s = (yield* drafting()).send(EditorMessage.ChangedChatScript());
      s.expectExact(RunJob.make({ name: "vapor", job: Job.Voice() }));
      s.resolve(RunJob, EditorMessage.FailedRunJob({ message: "x" }));

      const making = (yield* drafting({ stage: { stage: "sources" } })).send(
        EditorMessage.ChangedChatScript(),
      );
      making.expectNone();
    }),
  );
});

describe("a draft that waits for your decision", () => {
  it.effect("waits once the agent has written it, and is remembered for the video", () =>
    Effect.gen(function* () {
      const s = (yield* drafting(writingDraft)).send(EditorMessage.SettledChatAgent());
      assert.deepInclude(s.model.drafting, { phase: WAITING, agentWorking: false, stage: null });
      assert.deepStrictEqual(s.model.draftPhases, { vapor: "1" });
      s.expectExact(remember("vapor", WAITING));
      wrote(s);
    }),
  );

  it.effect("does not wait after a run that was not writing a draft", () =>
    Effect.gen(function* () {
      const s = (yield* drafting({ stage: { stage: "sources" }, agentWorking: true })).send(
        EditorMessage.SettledChatAgent(),
      );
      assert.deepInclude(s.model.drafting, { phase: NONE, stage: null });
      s.expectNone();
    }),
  );

  it.effect("becomes the first version on your click, and is forgotten", () =>
    Effect.gen(function* () {
      const s = (yield* drafting({ phase: WAITING }, { draftPhases: { vapor: "1" } })).send(
        EditorMessage.ClickedFirstVersion(),
      );
      assert.deepInclude(s.model.drafting, { phase: NONE, stage: { stage: "sources" } });
      assert.deepStrictEqual(s.model.drafting.seed, {
        id: 1,
        text: firstVersionRequest,
        level: "spend",
        fresh: true,
      });
      assert.deepStrictEqual(s.model.draftPhases, {});
      s.expectExact(remember("vapor", NONE), showChat);
      wrote(s);
    }),
  );

  it.effect("keeps waiting while you ask for another angle", () =>
    Effect.gen(function* () {
      const s = (yield* drafting({ phase: WAITING })).send(EditorMessage.ClickedAnotherAngle());
      assert.deepStrictEqual(s.model.drafting.phase, WAITING);
      assert.deepStrictEqual(s.model.drafting.seed, {
        id: 1,
        text: otherAngleRequest,
        level: "look",
      });
      s.expectExact(showChat);
      wrote(s);
    }),
  );

  it.effect("is read again when another video opens", () =>
    Effect.gen(function* () {
      const s = (yield* drafting({ phase: WAITING }, { draftPhases: { other: "1" } }))
        .send(EditorMessage.ChangedVideoSelect({ name: "intro" }))
        .resolve(RunJob, created(stateOf("intro")));
      assert.deepStrictEqual(s.model.drafting.phase, NONE);
      wrote(s);

      s.send(EditorMessage.ChangedVideoSelect({ name: "other" })).resolve(
        RunJob,
        created(stateOf("other")),
      );
      assert.deepStrictEqual(s.model.drafting.phase, WAITING);
      wrote(s);
    }),
  );
});

describe("the stage the agent reports", () => {
  const stream = Subscription.keyOf("watchView", "vapor");

  it.effect("shows the stage and its note, and hides it when the agent is done", () =>
    Effect.gen(function* () {
      const s = (yield* drafting()).subscription(
        stream,
        EditorMessage.Viewed({ view: { type: "stage", stage: "voice", note: "part 2" } }),
      );
      assert.deepStrictEqual(s.model.drafting.stage, { stage: "voice", note: "part 2" });

      s.subscription(stream, EditorMessage.Viewed({ view: { type: "stage", stage: "done" } }));
      assert.isNull(s.model.drafting.stage);
    }),
  );

  it.effect("marks the agent as working while a run goes", () =>
    Effect.gen(function* () {
      const s = (yield* drafting()).send(EditorMessage.StartedChatAgent());
      assert.isTrue(s.model.drafting.agentWorking);
    }),
  );
});

describe("a brainstorm before the draft", () => {
  const brainstorming = (answered: boolean, fields: Partial<DraftingModel> = {}) =>
    drafting({ phase: brainstorm(answered), ...fields });

  it.effect("creates the video the same way as a draft right away", () =>
    Effect.gen(function* () {
      const s = (yield* dialog({ idea: "Vapor mode", newName: "vapor" })).send(
        EditorMessage.ClickedBrainstorm(),
      );
      s.expectExact(create("vapor", "Vapor mode", "Vapor mode"));
      s.resolve(RunJob, EditorMessage.FailedRunJob({ message: "x" }));

      const empty = (yield* dialog({ idea: " " })).send(EditorMessage.ClickedBrainstorm());
      empty.expectNone();
    }),
  );

  it.effect(
    "asks the agent to brainstorm, only looking, in a fresh conversation, and remembers it",
    () =>
      Effect.gen(function* () {
        const s = (yield* dialog({ idea: "Vapor mode" }))
          .send(EditorMessage.ClickedBrainstorm())
          .resolve(RunJob, created());
        assert.deepStrictEqual(s.model.drafting.seed, {
          id: 1,
          text: brainstormRequest("Vapor mode", "explainer"),
          level: "look",
          fresh: true,
          keepsLevel: true,
        });
        assert.deepStrictEqual(s.model.drafting.phase, brainstorm(false));
        assert.isNull(s.model.drafting.stage);
        assert.strictEqual(activeStage(s.model.drafting), "story");
        s.expectHas(remember("vapor", brainstorm(false)));
        wrote(s);
      }),
  );

  it.effect("is not undone by what the video had stored before it was drawn", () =>
    Effect.gen(function* () {
      const s = (yield* dialog({ idea: "Vapor mode" }, { draftPhases: { vapor: "1" } }))
        .send(EditorMessage.ClickedBrainstorm())
        .resolve(RunJob, created());
      assert.deepStrictEqual(s.model.drafting.phase, brainstorm(false));
      wrote(s);
    }),
  );

  it.effect("brainstorms about an article when the idea is a link", () =>
    Effect.gen(function* () {
      const idea = "https://example.com/a-post the numbers";
      const s = (yield* dialog({ idea }))
        .send(EditorMessage.ClickedBrainstorm())
        .resolve(RunJob, created());
      assert.strictEqual(
        s.model.drafting.seed?.text,
        articleBrainstormRequest("https://example.com/a-post", "the numbers", "explainer"),
      );
      wrote(s);
    }),
  );

  it.effect("keeps the style of the brainstorm for the draft", () =>
    Effect.gen(function* () {
      const s = (yield* dialog({ idea: "Pinia" }))
        .send(EditorMessage.PickedStyle({ style: "tutorial" }))
        .send(EditorMessage.ClickedBrainstorm())
        .resolve(RunJob, created());
      assert.deepStrictEqual(s.model.drafting.phase, brainstorm(false, "tutorial"));
      wrote(s);
    }),
  );

  it.effect("can become a draft once the agent has answered and while it is not working", () =>
    Effect.gen(function* () {
      const s = yield* brainstorming(false, { agentWorking: true });
      assert.isFalse(canDraftFromBrief(s.model.drafting));
      s.send(EditorMessage.SettledChatAgent());
      assert.deepStrictEqual(s.model.drafting.phase, brainstorm(true));
      s.expectExact(remember("vapor", brainstorm(true)));
      assert.isTrue(canDraftFromBrief(s.model.drafting));
      wrote(s);

      s.send(EditorMessage.StartedChatAgent());
      assert.isFalse(canDraftFromBrief(s.model.drafting));
      s.send(EditorMessage.SettledChatAgent());
      assert.isTrue(canDraftFromBrief(s.model.drafting));
    }),
  );

  it.effect("leaves Draft right away as it was, even after a brainstorm", () =>
    Effect.gen(function* () {
      const s = (yield* dialog({ idea: "Pinia", startWith: "brainstorm" }))
        .send(EditorMessage.SubmittedIdea())
        .resolve(RunJob, created());
      assert.deepStrictEqual(s.model.drafting.seed, {
        id: 1,
        text: draftRequest("Pinia", "explainer"),
        level: "edit",
      });
      assert.deepInclude(s.model.drafting, { phase: NONE, stage: { stage: "draft" } });
      wrote(s);
    }),
  );

  it.effect("does nothing on Draft the video before the agent has answered", () =>
    Effect.gen(function* () {
      const s = (yield* brainstorming(false)).send(EditorMessage.ClickedDraftFromBrief());
      assert.isNull(s.model.drafting.seed);
      s.expectNone();
    }),
  );

  it.effect("drafts from the brief in the same conversation, then waits like any draft", () =>
    Effect.gen(function* () {
      const s = (yield* brainstorming(true)).send(EditorMessage.ClickedDraftFromBrief());
      assert.deepStrictEqual(s.model.drafting.seed, {
        id: 1,
        text: draftFromBriefRequest("explainer"),
        level: "edit",
        keepsLevel: true,
      });
      assert.deepInclude(s.model.drafting, { phase: NONE, stage: { stage: "draft" } });
      assert.strictEqual(activeStage(s.model.drafting), "draft");
      s.expectExact(remember("vapor", NONE), showChat);
      wrote(s);

      s.send(EditorMessage.StartedChatAgent()).send(EditorMessage.SettledChatAgent());
      assert.deepStrictEqual(s.model.drafting.phase, WAITING);
      wrote(s);
    }),
  );

  it.effect("survives switching videos and a reload", () =>
    Effect.gen(function* () {
      const stored = { vapor: storedPhase(brainstorm(true))! };
      const s = (yield* start({ ...closed, draftPhases: stored }))
        .send(EditorMessage.ChangedVideoSelect({ name: "vapor" }))
        .resolve(RunJob, created());
      assert.deepStrictEqual(s.model.drafting.phase, brainstorm(true));
      wrote(s);
    }),
  );

  it.effect(
    "ends when the conversation is cleared, because the agent no longer knows the brief",
    () =>
      Effect.gen(function* () {
        const s = (yield* brainstorming(true)).send(EditorMessage.ClearedChat());
        assert.deepStrictEqual(s.model.drafting.phase, NONE);
        s.expectExact(remember("vapor", NONE));
        wrote(s);

        const waiting = (yield* drafting({ phase: WAITING })).send(EditorMessage.ClearedChat());
        assert.deepStrictEqual(waiting.model.drafting.phase, WAITING);
      }),
  );

  it.effect("ends when a request starts a fresh conversation", () =>
    Effect.gen(function* () {
      const s = (yield* brainstorming(true)).send(EditorMessage.ClickedReview());
      assert.deepStrictEqual(s.model.drafting.phase, NONE);
      s.expectExact(remember("vapor", NONE), showChat);
      wrote(s);
    }),
  );
});
