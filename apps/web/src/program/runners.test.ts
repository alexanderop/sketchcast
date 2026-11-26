import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { release, tick } from "./runners";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

it("answers with the seconds that passed once the time is up", async () => {
  const ticked = tick({ ms: 1000 }, new AbortController().signal);
  await vi.advanceTimersByTimeAsync(1000);
  await expect(ticked).resolves.toEqual({ _tag: "Ticked", seconds: 1 });
});

it("answers with nothing when it is aborted before the time is up", async () => {
  const run = new AbortController();
  const ticked = tick({ ms: 1000 }, run.signal);
  run.abort();
  await expect(ticked).resolves.toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
});

it("stops every track of a stream", () => {
  const tracks = [{ stop: vi.fn() }, { stop: vi.fn() }];
  release({ getTracks: () => tracks } as unknown as MediaStream);
  for (const track of tracks) expect(track.stop).toHaveBeenCalledOnce();
});
