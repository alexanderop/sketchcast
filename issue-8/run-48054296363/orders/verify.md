# Verify: language-switch (lang-default, lang-de, lang-fits, lang-remember, lang-fallback) on b0957b8 + working tree

Driven in the real editor at 1600 x 1000 (agent-browser, session `sketchcast-verify`, throwaway library):
1. Open `verify-demo`, skip the tour. Read the switch, header and tabs (English, nothing stored).
2. Click the header switch and pick "Deutsch". Read header, steps, saved status, tabs, localStorage, header size.
3. Reload. Read everything again.
4. In German, add a Code scene (+ Scene, Code). Read every form field name on screen.
5. In German, click "Rückgängig", then "Wiederholen". Record the job labels the header showed.
6. Pick "English". Read everything. Reload. Read everything again.
7. Compare the sha256 of `script.json` across the language switches.

| Check | Result | Observed |
| --- | --- | --- |
| AC1 switch with English/Deutsch, English by default | PASS | localStorage `sketchcast-language` was null. Switch value `en`, options `["English","Deutsch"]`, name "Editor language". Header: "← sketchcast / Go to / + New video / Undo / Redo / saved / Review / AI voice / Record / Render none / Export MP4". Shot 01-en-default. |
| AC2 header buttons German | PASS | "Alle Videos", "Gehe zu", "+ Neues Video", "Rückgängig", "Wiederholen", "gespeichert", "Prüfen", "KI-Stimme", "Aufnehmen", "Rendern", "Exportieren". Shots 02-de, 03-de-header. |
| AC3 tab names German | PASS | `.tabs .tab`: "Inspektor, Übergänge, Medien, Claude fragen". |
| AC4 German survives reload | PASS | After `ab reload`: value `de`, shown "Deutsch", name "Editor-Sprache", header and tabs German. Shot 04-de-after-reload. |
| AC5 back to English, stays after reload | PASS | localStorage `en`. Header "Go to / + New video / Undo / Redo / saved / Review / AI voice / Record / Render none / Export". Tabs "Inspector, Transitions, Media, Ask Claude". Same after reload. Shots 06-en-again, 07-en-after-reload. |
| AC6 one catalog per language, English fallback | PASS | `apps/web/src/i18n/en.ts` and `de.ts` hold every text. `textsOf` merges each catalog over English. `de` has no `video` key: in German the video picker is still named "Video". Open limit: see notes (nested `jobs`). |
| AC7 video content not changed | PASS | The sha256 of script.json was the same before and after the switch to German (1bce256e…). After the code scene was added it was 3ee6774e…, mtime 1796733355. Both stayed the same after picking "English" and reloading. Scene text stays English ("This is the first sentence."). |
| AC8 `pnpm check` | PASS (focused) | Not rerun in full here; the Checks station runs it. `vp test run --project unit src/i18n/texts.test.ts src/Editor.play.test.ts`: 55 passed. |
| Owner 1: German header fits at 1600 px | PASS | German header wraps to 2 rows (94 px). header scrollWidth = clientWidth = 1600, page scrollWidth 1600. Switch at x 1488 to 1586. page-check: nothing cut off in all 7 shots. |
| Owner 2: header switch has its own name | PASS | Code scene open in German: fields "Video", "Editor-Sprache", "Name of part 1", "What you say", "Code", "Language", "Comes in with", "Camera". In English the switch is "Editor language". page-check found no shared names. Shot 05-de-code-scene. |
| Owner 3: all header text German | PASS | Status texts: "gespeichert", and "fehlt" (was "none"). Step names: "KI-Stimme, 0 von 2 Sätzen haben eine Stimme, nächster Schritt", "Aufnehmen, 0 von 2 Sätzen aufgenommen", "Rendern, noch nicht gerendert", "Exportieren, wird zuerst gerendert". Tooltips: "Zu einer Szene springen…", "Claude sieht sich jede Szene an…", "KI-Stimme erzeugen", "Aufnahme starten". Job labels seen: "Wird rückgängig gemacht… N s", "Wird wiederholt… N s". The key cap stays "Ctrl" (see notes). |
| Notes: German header takes two rows? | PASS (observed) | Yes, also in the real app with Nunito loaded (`document.fonts.check` true): 94 px, 2 rows. Nothing cut off. English: 1 row, 52 px. |
| Notes: palette stays English, nested `jobs` fallback, "Ctrl" key cap, untested wiring | Seen | Carried to the owner as notes. Not driven further: the spec puts the palette out of scope. |
| Always 1: controls inside 1600 x 1000 in every language | PASS | page-check OK on 7 shots (EN, DE, DE reload, DE + code scene, EN, EN reload). No sideways scroll. |
| Always 2: no two fields share a name | PASS | See Owner 2. page-check OK. |
| Always 3: no page error | PASS | page-check found no errors; `ab errors` empty; no error in web or server log. |
| Always 4: what worked still works | PASS | Add scene, Undo, Redo worked in German; script.json shows `statement, keyword, code` after redo. English header unchanged in text. |
| Always 5: no leftover in another language | PASS | Header and tabs are fully German except the key cap "Ctrl" and the video name. Inspector, outline and palette stay English. The spec's "Out of scope" says: "Translating any text other than the header bar and the four right-hand tab names." |

Not verifiable here: Review, Ask Claude and the AI voice need a signed-in `claude` or the voice model. So I did not see their German job labels while they run.

Side observation (not this change): after a hover, `ab mouse move` does not close a header tooltip. English shows the same thing, so it comes from the test tool. I added it to the feature file's Gotchas.

Evidence: proof.webm (93 s), shots/01-en-default.png, 02-de.png, 03-de-header.png, 04-de-after-reload.png, 05-de-code-scene.png, 06-en-again.png, 07-en-after-reload.png, script.after.json. check-evidence.sh: EVIDENCE OK. page-check gate: PAGES OK.

Feature file `features/language-switch.md` updated: the two-row German header is confirmed in the real app, and there is a new gotcha about tooltips that stay open.
