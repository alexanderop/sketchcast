import { expect, it } from "vite-plus/test";

import { sketchcast, type Script } from "./sketchcast.ts";

const video: Script = {
  title: "Scenario",
  parts: [
    {
      name: "The problem",
      scenes: [{ type: "statement", text: "One claim.", say: "This is the first sentence." }],
    },
  ],
};

it("an edit is saved to the script, and undo puts the old script back", async () => {
  await using app = await sketchcast({ scenario: video });
  await app.open("scenario");
  const partName = app.page.getByRole("textbox", { name: "Name of part 1" });
  const undo = app.page.getByRole("button", { name: "Undo" });

  await partName.fill("Renamed in the browser");
  await partName.blur();
  // Undo is enabled only once the server has written the change and reported one step of history.
  await expect.poll(() => undo.isEnabled()).toBe(true);
  await app.screenshot("edit-saved");
  expect(app.script("scenario").parts[0]?.name).toBe("Renamed in the browser");

  await undo.click();
  await expect.poll(() => partName.inputValue()).toBe("The problem");
  expect(app.script("scenario").parts[0]?.name).toBe("The problem");
});
