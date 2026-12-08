import { describe, expect, it } from "vite-plus/test";

import { en, type Texts } from "./en.ts";
import { LANGUAGES, textsOf } from "./texts.ts";

describe("the texts", () => {
  it("offers English first, then Deutsch", () => {
    expect(LANGUAGES).toEqual(["en", "de"]);
    expect(LANGUAGES.map((language) => textsOf(language).name)).toEqual(["English", "Deutsch"]);
  });

  it("gives the English catalog for English", () => {
    expect(textsOf("en")).toEqual(en);
  });

  const words = (Object.keys(en) as Array<keyof Texts>).filter(
    (key) => typeof en[key] === "string" && key !== "video",
  );

  it.each(words)("has a German %s", (key) => {
    expect(textsOf("de")[key]).not.toBe(en[key]);
  });

  it("has a German text for every job", () => {
    const jobs = textsOf("de").jobs;
    for (const [tag, text] of Object.entries(en.jobs)) {
      expect(jobs[tag as keyof typeof jobs]).not.toBe(text);
    }
  });

  it("counts in German", () => {
    const de = textsOf("de");
    expect(de.voiced(3, 4)).toBe("3 von 4 Sätzen haben eine Stimme");
    expect(de.recorded(1, 4)).toBe("1 von 4 Sätzen aufgenommen");
    expect(de.continueRecording(2)).toBe("Aufnahme mit Teil 2 fortsetzen");
  });

  it("shows English for a text German leaves out", () => {
    expect(textsOf("de").video).toBe("Video");
  });
});
