import { describe, expect, it } from "vite-plus/test";

import { selectorOf, shouldStartTour, TOUR_STEPS } from "./Tour.logic";

describe("TOUR_STEPS", () => {
  it("gives every step its own id and its own target", () => {
    expect(new Set(TOUR_STEPS.map((step) => step.id)).size).toBe(TOUR_STEPS.length);
    expect(new Set(TOUR_STEPS.map((step) => step.target)).size).toBe(TOUR_STEPS.length);
  });

  it("gives every step a title and one or two short sentences", () => {
    for (const step of TOUR_STEPS) {
      expect(step.title.trim()).not.toBe("");
      expect(step.target.trim()).not.toBe("");
      const sentences = step.body.split(/[.!?](?=\s|$)/).filter((part) => part.trim());
      expect(sentences.length).toBeGreaterThanOrEqual(1);
      expect(sentences.length).toBeLessThanOrEqual(2);
      expect(step.body.split(/\s+/).length).toBeLessThanOrEqual(22);
    }
  });

  it("finds a step's target by its data-tour attribute", () => {
    expect(selectorOf(TOUR_STEPS[0]!)).toBe('[data-tour="script"]');
  });
});

describe("shouldStartTour", () => {
  const moment = { seen: false, hasVideo: true, needsAttention: false };

  it("starts the first time a video is open", () => {
    expect(shouldStartTour(moment)).toBe(true);
  });

  it("does not start again once it was seen", () => {
    expect(shouldStartTour({ ...moment, seen: true })).toBe(false);
  });

  it("does not start without a video", () => {
    expect(shouldStartTour({ ...moment, hasVideo: false })).toBe(false);
  });

  it("waits while something else needs you", () => {
    expect(shouldStartTour({ ...moment, needsAttention: true })).toBe(false);
  });
});
