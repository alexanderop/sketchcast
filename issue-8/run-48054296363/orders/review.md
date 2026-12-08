# Review: English / Deutsch language switch

Reviewers (interrogate): Reviewer A on opus (high) checked the acceptance criteria and the logic. Reviewer B on sonnet (high) checked the standing criteria, nearby texts and how strong the tests are. Each one worked in its own worktree with `.factory/change.patch` applied. I reran every finding myself in the reviewer's worktree, then removed both worktrees. The main working tree is unchanged.

## Acceptance criteria
1. Switch with exactly "English" and "Deutsch", English by default: **met**. Both reviewers checked this in Chromium. Garbage stored values fall back to `en`.
2. The header buttons and labels turn German: **met**.
3. The four tab names turn German: **met**.
4. The choice survives a reload: **met**. The real `readInitialPreferences` reads back `sketchcast-language`.
5. Back to English, and it stays English after a reload: **met**.
6. One catalog per language, with the English fallback: **met** for every text the user sees today. The fallback works one level deep only, and the nested `jobs` group falls back as a whole. See Notes.
7. Video content is not changed: **met**. Switching does not change `draft` or `state`. Its only command is `WritePreference`, and there is no save.
8. `pnpm check`: this station did not run it. The Checks station runs it. Both reviewers found the typecheck clean, and the new tests pass.

## Owner comments
- O1, everything in the header fits at 1600 px: **met**. In German the header wraps to two rows (94 px) instead of being cut off. Reviewer B measured idle, not-saved, busy and busy plus not-saved, in both languages, at 1600, 1400 and 1280 px. `scrollWidth` equals `clientWidth`, nothing scrolls sideways, and the switch's right edge is at 1586 or less.
- O2, the header switch gets its own name: **met**. It is "Editor language" / "Editor-Sprache", which differs from the code scene's "Language".
- O3, all header text in German: **met** for "saved", "none", the step status, the busy labels and the tooltips. The key cap "Ctrl" stays as it is. See Notes.

## Standing criteria
1. The added control is inside 1600 x 1000 in every language: **met** (measured by both reviewers).
2. No shared accessible names: **met**.
3. No page errors: **met**. The console was clean while switching both ways.
4. What worked before still works: **met**. The English output is byte-identical to HEAD, and every caller of `stepsOf` and `Steps` compiles.
5. No accidental leftovers: **met**. The only possible leftover is the "Ctrl" key cap, which is a note.

## Kept findings (problems)
None.

## Notes
- The nested `jobs` group cannot fall back to English one job at a time (Reviewer A, confirmed).
- The German header shows the key cap "Ctrl", not "Strg" (Reviewer A, confirmed by reading the code).
- Some header wiring and two CSS rules have no test (Reviewer B, confirmed by three code edits that left every test passing).

## Dropped findings
- Reviewer A: 0 dropped.
- Reviewer B: 0 dropped. B's possible finding about English wrapping it could not prove was never reported. The two-row German header is already in the Build notes.

## Decisions taken without asking
- I judged the `jobs` fallback gap a note, not a problem. Every text the user sees today is correct, and the gap only matters if someone later adds a German catalog that leaves out a single job text. The compiler then rejects that catalog. It does not show a wrong text.
- I judged "Ctrl" a note. It is a key-cap label from the shared `Kbd` widget, which follows the platform, not the UI language. The same widget also draws keys outside the header, which is out of scope.
