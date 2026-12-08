# Verify: language switch (English / Deutsch) on 8b299d6 + change.patch

Entry point: the editor at http://localhost:4392/v/verify-demo, throwaway library. Feature file: features/language-switch.md.

Driven (all recorded in proof.webm):
1. Fresh browser, nothing stored. Skipped the tour. Read the header and the tabs.
2. Clicked the language switch in the header and picked "Deutsch".
3. Reloaded the page.
4. Picked "English" in the switch.
5. Reloaded the page.

Texts were read from the DOM after each step with `.verify/probe.js`.

| # | Criterion | Result | Observed |
| --- | --- | --- | --- |
| 1 | Switch with exactly English and Deutsch; English on first load | PASS | localStorage `sketchcast-language` was null. Switch options ["English","Deutsch"], value `en`, shows "English". Header and tabs English as before (shots/01). |
| 2 | Deutsch turns the header German | PASS | "+ Neues Video", "Rückgängig", "Wiederholen", "Prüfen", "Aufnehmen", "Rendern", "Exportieren". Also "Alle Videos", "Gehe zu", "KI-Stimme", switch label "Sprache" (shots/02). |
| 3 | Tab names German | PASS | Tabs "Inspektor", "Übergänge", "Medien", "Claude fragen" (shots/02, shots/03). |
| 4 | German survives a reload | PASS | After reload: same German texts, switch value `de` shows "Deutsch", store holds `de` (shots/03). |
| 5 | English again, and stays after reload | PASS | After picking English: "Undo", "Redo", "Inspector"... store `en` (shots/04). After reload still English, switch "English" (shots/05). |
| 6 | One catalog per language; missing German text falls back to English | PASS | `apps/web/src/i18n/en.ts` and `de.ts`; `textsOf` in `texts.ts` is the only reader (Editor.view.ts imports it). `de.ts` has no `video` key; in the live German editor the video picker's aria-label is "Video". |
| 7 | Video content not changed; script.json not changed | PASS | sha256 of `$LIBRARY/verify-demo/script.json` is the same before and after the journey (`sha256sum -c`: OK). Copy in script.after.json. Outline, scene texts and inspector fields stayed English in German mode. `git status videos` is clean. |
| 8 | `pnpm check` passes | PASS | exit 0. 1088 unit tests and 185 browser tests passed, `vp run: 7/7 successful`. Log: pnpm-check.log. |

## Observation (not an acceptance criterion)

In German, at a 1600 x 1000 window, the header is 1637 px wide in a 1600 px window. The language switch's right edge is at x=1636, so it is cut off at the right edge: "Deutsch" shows, its arrow does not. The video picker shrinks to 110 px and shows "verify-den…". In English the header fits (1600/1600). The switch still works when clicked. The spec leaves layout out, so this is not a FAIL. It is worth a follow-up (shots/06).

Also seen: the step buttons' accessible names mix languages ("Aufnehmen, 0 of 2 sentences recorded"). The spec leaves these texts out on purpose.

Not driven: none of the criteria needs AI, a microphone or rendering.

Evidence: proof.webm (13.3 s), shots/01-english-first-load.png, shots/02-deutsch-picked.png, shots/03-deutsch-after-reload.png, shots/04-english-picked.png, shots/05-english-after-reload.png, shots/06-deutsch-header-width.png, script.after.json, pnpm-check.log, probe.js

Skill update: added `.claude/skills/verify-sketchcast/features/language-switch.md` and linked it from `features/README.md`.

check-evidence.sh: EVIDENCE OK. cleanup.sh ran.
