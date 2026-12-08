# Review: English/Deutsch language switch in the editor header

I reviewed the scope `git diff HEAD` plus the new `apps/web/src/i18n/` files. This is the same change as `.factory/change.patch`, which I checked with `diff`. The intent is `.factory/spec.md`. Two reviewers tried to break the change, each in its own worktree with the patch applied: Reviewer A on opus (high) and Reviewer B on sonnet (high). I ran `pnpm check` myself in a third worktree. All worktrees are removed now, and the main working tree is unchanged.

## Acceptance criteria
1. Met. The header has a `<select>` with the options "English" (`en`) and "Deutsch" (`de`). With nothing stored, the default is `en`. Checked by `Preferences.test.ts` (empty store and `"fr"` both give `en`) and by the play test (the combobox has value `en`). Reviewer A compared the English header and tab DOM with the version before the change. It is the same apart from the new select.
2. Met. In German the header shows "+ Neues Video", "Rückgängig", "Wiederholen" and "Prüfen", and the step buttons show "Aufnehmen", "Rendern" and "Exportieren". The play test checks this. Reviewer B removed `textsOf(model.language)` from `stepsOfModel`, and the play test then failed.
3. Met. The tab names are "Inspektor", "Übergänge", "Medien" and "Claude fragen" (play test).
4. Met. The language is stored under `sketchcast-language` and read back in `readInitialPreferences`, then copied into the model by `initialModel`. The play test mounts with remembered `de`. Reviewer A also stored `de` in real Chromium (browser project), and the select showed `de`. `mountEditor.ts` is the only mount path, and `Editor.fixtures.ts` is the only other place that builds `InitialPreferences`.
5. Met. Switching back to English shows "Undo" and "Inspector" again, and the store holds `en` (play test).
6. Met. `i18n/en.ts` and `i18n/de.ts` are the catalogs, and `textsOf` is the only reader. German leaves out `video`, and `textsOf("de").video === "Video"` is tested.
7. Met. `ChangedLanguageSelect` only changes `language` and runs the preference write. The story test checks that draft and state are unchanged and that no other command runs. No script.json file is in the diff.
8. Met. `pnpm check` exited 0 in my own run (1088 unit tests and 185 browser tests passed). Reviewers A and B also got exit 0.

No change goes beyond the spec. Translating the header tooltips, "All videos" and "Go to" is part of "the buttons and labels of the header bar". The one-clause update to `docs/primitives.yaml` follows CLAUDE.md.

## Kept findings
None.

## Dropped findings
- Reviewer A: 2 dropped.
  1. **Two comboboxes named "Language".** The header switch has the same accessible name as the code scene's language select (`SceneForm.fields.ts:128`, an existing `<label><span>Language</span><select>`). I reran Reviewer A's scratch test `pnpm --filter @sketchcast/web exec vp test run --project unit src/zzReviewA.language.test.ts` in its worktree. With a code scene selected it printed `HtmlPlay.expect(role "combobox", name "Language").toHaveValue("en"): 2 elements match`. The failure is real, but no acceptance criterion requires the name to be unique, so it does not break the spec. I dropped it as a blocker. Note for the owner: when a code scene is selected, a screen reader announces two "Language" comboboxes, and a locator by role and name becomes ambiguous. The verify station should find the switch inside the `header`, or the catalogs could name it something like "Interface language" / "Sprache der Oberfläche".
  2. **English in the German step buttons.** Their accessible names and tooltips still contain English `says`/`action` text, for example "Aufnehmen, 0 of 4 sentences recorded". The run confirmed it. The spec puts these texts out of scope, and the plan accepts this mixed language on purpose, so it is not a defect.
- Reviewer B: 0 findings. Reviewer B listed two points from reading alone, without a run, so I counted neither as a finding:
  - `Catalog` is `Partial`, so `de.ts` can leave out a key without a type error. That is the fallback the spec asks for, and a test checks the German keys the spec names.
  - The new select takes the video picker's flex width. Nothing was measured, and the spec does not cover layout.

## Agreement
The reviewers agree that the acceptance criteria hold on the real code, that `pnpm check` passes, and that no e2e or bombadil locator breaks. Only Reviewer A found the duplicate "Language" name. Reviewer B checked only the header and the `scripts/` locators, not the inspector forms.
