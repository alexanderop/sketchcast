import { describe, expect, it } from "vite-plus/test";

import { imageFileOf, promptFor } from "./imagePrompt.logic.ts";

describe("generated images", () => {
  it.each([
    { name: "Sudoku Gap", file: "sudoku-gap.png" },
    { name: "../../secret.png", file: "secret.png" },
    { name: "!!!", file: "image.png" },
  ])("$name is saved as $file", ({ name, file }) => {
    expect(imageFileOf(name)).toBe(file);
  });

  it("asks for the video's colours, no text, and one file", () => {
    const prompt = promptFor(" a lighthouse ");
    expect(prompt).toContain("#13171d");
    expect(prompt).toContain("No text, letters, numbers or logos");
    expect(prompt).toContain("Subject: a lighthouse Save it as ./out.png");
  });
});
