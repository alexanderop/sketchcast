import { expect, it } from "vite-plus/test";

import { story } from "../../test/story";
import { defineProgram, interrupt, launch, type Interrupt, type Step } from "./program";

// The smallest program worth writing: a button that plays one clip and stops it again. It is the
// example the tutorial video builds step by step, kept here so that it stays true.
type Model = "idle" | "playing";
type Message = { readonly _tag: "Clicked" } | { readonly _tag: "Ended" };
interface Play {
  readonly _tag: "Play";
}

const play: Play = { _tag: "Play" };
const stop: Interrupt = interrupt("Play");

function update(model: Model, msg: Message): Step<Model, Play> {
  if (msg._tag === "Ended") return ["idle"];
  if (model !== "idle") return ["idle", stop];
  return ["playing", play];
}

const Player = defineProgram<Model, Message, Play, void>({
  init: () => "idle",
  update,
  latestOnly: ["Play"],
});

it("plays on a click and is idle again when the clip ends", () => {
  const player = story(Player, undefined);
  player.send({ _tag: "Clicked" });
  expect(player.model).toBe("playing");

  player.resolve(play, { _tag: "Ended" });
  expect(player.model).toBe("idle");
});

it("stops the clip on a second click", () => {
  const player = story(Player, undefined).send({ _tag: "Clicked" }).send({ _tag: "Clicked" });
  expect(player.model).toBe("idle");
  expect(player.interrupted).toEqual([play]);
});

it("runs a real runner that ends the clip itself", async () => {
  const runtime = launch(Player, {
    props: () => undefined,
    runners: { Play: async (): Promise<Message> => ({ _tag: "Ended" }) },
  });

  runtime.send({ _tag: "Clicked" });
  expect(runtime.model()).toBe("playing");
  await runtime.idle();

  expect(runtime.model()).toBe("idle");
});
