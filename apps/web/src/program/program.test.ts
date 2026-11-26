import { expect, it } from "vite-plus/test";

import { defineProgram, interrupt, launch, type Runner } from "./program";

type Message =
  | { readonly _tag: "Asked"; readonly id: number }
  | { readonly _tag: "Answered"; readonly id: number }
  | { readonly _tag: "Cancelled" };
interface Fetch {
  readonly _tag: "Fetch";
  readonly id: number;
}

const Answers = (latestOnly: boolean) =>
  defineProgram<ReadonlyArray<number>, Message, Fetch, void>({
    init: () => [],
    ...(latestOnly ? { latestOnly: ["Fetch"] } : {}),
    update: (model, message) => {
      switch (message._tag) {
        case "Asked":
          return [model, { _tag: "Fetch", id: message.id }];
        case "Answered":
          return [[...model, message.id]];
        case "Cancelled":
          return [model, interrupt("Fetch")];
      }
    },
  });

// A runner the test finishes by hand: `finish(id)` ends the fetch with that id.
const byHand = () => {
  const open = new Map<number, { answer: () => void; signal: AbortSignal }>();
  const Fetch: Runner<Message, Fetch> = ({ id }, signal) =>
    new Promise((resolve) => {
      open.set(id, { answer: () => resolve({ _tag: "Answered", id }), signal });
    });
  return {
    runners: { Fetch },
    finish: (id: number) => open.get(id)?.answer(),
    aborted: (id: number) => open.get(id)?.signal.aborted,
  };
};

it("runs a Command and sends the Message it ends with", async () => {
  const { runners, finish } = byHand();
  const seen: ReadonlyArray<number>[] = [];
  const runtime = launch(Answers(false), {
    props: () => undefined,
    runners,
    onModel: (model) => seen.push(model),
  });

  runtime.send({ _tag: "Asked", id: 1 });
  finish(1);
  await runtime.idle();

  expect(runtime.model()).toEqual([1]);
  expect(seen.at(-1)).toEqual([1]);
});

it("runs Commands side by side unless only the newest counts", async () => {
  const { runners, finish, aborted } = byHand();
  const runtime = launch(Answers(false), { props: () => undefined, runners });

  runtime.send({ _tag: "Asked", id: 1 });
  runtime.send({ _tag: "Asked", id: 2 });
  finish(2);
  finish(1);
  await runtime.idle();

  expect(aborted(1)).toBe(false);
  expect(runtime.model()).toEqual([2, 1]);
});

it("stops the run before it and drops its Message when only the newest counts", async () => {
  const { runners, finish, aborted } = byHand();
  const runtime = launch(Answers(true), { props: () => undefined, runners });

  runtime.send({ _tag: "Asked", id: 1 });
  runtime.send({ _tag: "Asked", id: 2 });
  finish(1);
  finish(2);
  await runtime.idle();

  expect(aborted(1)).toBe(true);
  expect(runtime.model()).toEqual([2]);
});

it("sends the Messages a runner hands over while it runs, and none after it was interrupted or ended", async () => {
  const handed: Array<(message: Message) => void> = [];
  const finished: Array<() => void> = [];
  const Fetch: Runner<Message, Fetch> = (_command, _signal, send) =>
    new Promise((resolve) => {
      handed.push(send);
      finished.push(() => resolve(undefined));
    });
  const runtime = launch(Answers(false), { props: () => undefined, runners: { Fetch } });

  runtime.send({ _tag: "Asked", id: 1 });
  handed[0]!({ _tag: "Answered", id: 10 });
  handed[0]!({ _tag: "Answered", id: 11 });
  expect(runtime.model()).toEqual([10, 11]);

  runtime.send({ _tag: "Cancelled" });
  handed[0]!({ _tag: "Answered", id: 12 });

  runtime.send({ _tag: "Asked", id: 2 });
  finished[0]!();
  finished[1]!();
  await runtime.idle();
  handed[1]!({ _tag: "Answered", id: 13 });

  expect(runtime.model()).toEqual([10, 11]);
});

it("interrupts a running Command on request and when it stops", async () => {
  const { runners, finish, aborted } = byHand();
  const runtime = launch(Answers(false), { props: () => undefined, runners });

  runtime.send({ _tag: "Asked", id: 1 });
  runtime.send({ _tag: "Cancelled" });
  runtime.send({ _tag: "Asked", id: 2 });
  runtime.stop();
  finish(1);
  finish(2);
  await runtime.idle();

  expect(aborted(1)).toBe(true);
  expect(aborted(2)).toBe(true);
  expect(runtime.model()).toEqual([]);
});
