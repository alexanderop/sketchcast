import { handoff } from "./director.ts";
import { expect, it } from "vite-plus/test";
import { illustrations } from "@sketchcast/contracts/director";
import { decodeVideoSync } from "@sketchcast/contracts/video";
import { art, note, relay } from "./ink.ts";
import { canvas, say } from "./motion.ts";
import { canvasScene } from "./scenes/canvas.ts";
import { checkVideo } from "./rules.ts";
import { illustration } from "./sketch/illustrations.ts";

const plan = { start: 0, duration: 4, beats: [{ file: "", at: 0.2, length: 3 }] };
it("renders each drawing in the program as an editable layer", async () => {
  for (const kind of illustrations) {
    const item = art("demo", kind, [0.5, 0.5], kind === "underline" ? 0.05 : 0.3, "blue");
    const scene = canvas([item], say("Hello."));
    expect(
      checkVideo(decodeVideoSync({ title: "Test", parts: [{ name: "First", scenes: [scene] }] })),
    ).toEqual([]);
    const html = await canvasScene(
      scene,
      plan,
      "page",
      () => "",
      () => {},
    );
    expect(html).toContain('data-place="item:demo"');
    expect(html).toContain("<svg xmlns=");
    expect(html).not.toContain("NaN");
  }
});
it("keeps the orbit backdrop deterministic and makes state changes visible", () => {
  const svg = () => illustration({ kind: "orbit" }, "#aabbcc");
  expect(svg()).toBe(svg());
  expect(illustration({ kind: "agent", state: "success" }, "#aabbcc")).not.toBe(
    illustration({ kind: "agent", state: "error" }, "#aabbcc"),
  );
  expect(() => illustration({ kind: "server" }, "#bad;")).toThrow();
});
it("carries a message on an editable curved path and preserves the handwritten note", () => {
  const route = relay("job", [0.15, 0.5], [0.85, 0.5], "blue", -0.18);
  const scene = canvas(
    [...route.items, note("label", "Job", [0.5, 0.6], 0.05)],
    say("Run the job.", route.moves),
  );
  expect(checkVideo({ title: "Test", parts: [{ name: "First", scenes: [scene] }] })).toEqual([]);
  expect(scene.items[2]?.font).toBe("hand");
  const poses = route.moves.filter((move) => move.do === "move");
  expect(poses[1]?.place?.y).toBeLessThan(poses[3]!.place!.y!);
  expect(poses[3]!.place!.x! + scene.items[1]!.w / 2).toBeCloseTo(0.85);
});
it("places a word-timed illustrated pipeline inside the editor's canvas limits", () => {
  const scene = handoff(
    "Push a change",
    [
      { id: "branch", kind: "branch", label: "Branch" },
      { id: "jobs", kind: "queue", label: "Jobs", cue: "queue" },
      { id: "worker", kind: "worker", label: "Worker", cue: "worker" },
    ],
    "A queue feeds the worker.",
  );
  expect(checkVideo({ title: "Test", parts: [{ name: "First", scenes: [scene] }] })).toEqual([]);
  expect(scene.steps[0]?.moves?.find((m) => m.on === "to-worker-mail")?.cue).toBe("worker");
  expect(scene.items.find((item) => item.id === "worker")?.art?.kind).toBe("agent");
});
