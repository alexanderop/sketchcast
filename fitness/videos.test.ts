import { folderFiles } from "@sketchcast/core/files.node";
import { listVideos, loadVideo, dirOf } from "@sketchcast/core/pipeline";
import { checkVideo } from "@sketchcast/core/rules";
import { expect, it } from "vite-plus/test";

it("every saved video still passes the script rules", () => {
  const names = listVideos();
  expect(names.length).toBeGreaterThan(0);
  const broken = names
    .map((name) => ({ name, problems: checkVideo(loadVideo(name), folderFiles(dirOf(name))) }))
    .filter(({ problems }) => problems.length);
  // A rule change that breaks a saved video needs the video fixed in the same change.
  expect(broken).toEqual([]);
});
