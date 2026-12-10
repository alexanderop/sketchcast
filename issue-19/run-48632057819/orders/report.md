# Verify: notice close button named "Close note" on dbe9be5 (+ change.patch)

Driven (one recording, `proof.webm`, 40.5 s), in the real editor at 1600 x 1000:
1. Skip the welcome tour.
2. Click **AI voice** in the header. The job fails at once (no `uv` on CI), and a notice "The AI voice failed / spawnSync uv ENOENT" shows in the region "Notifications (F8)".
3. Read the accessibility tree and the DOM of the region. Run a role query for a button named "Close".
4. Click the button named "Close note". The notice goes away.
5. Click **AI voice** twice more. Two notices show. Close them one at a time.
6. Nearby journey (edit-and-undo): rename part 1, Undo, Redo, and read `script.json` after each step.

## Acceptance criteria

| Check | Result | Observed |
| --- | --- | --- |
| 1. The × button of a notice is named "Close note", one per notice | PASS | `ab snapshot -i`: region "Notifications (F8)" holds `button "Close note"`. DOM: `[{label:"Close note", class:"close", text:""}]`. With 2 notices: 2 `role=alert` and 2 buttons named "Close note". `ab find role button --name "Close note" --exact` clicks it. |
| 2. No button in the notices panel is named only "Close" | PASS | `ab find role button --name Close --exact` fails: "none match name Close". The region's only buttons are "Close note". |
| 3. Clicking the × button still removes that notice | PASS | 1 notice → click → 0 alerts, 0 buttons. 2 notices → click the first → 1 alert, 1 button → click → 0. |
| 4. The button looks the same: same icon, size, place, no visible text | PASS | The diff changes only the `aria-label` string; no CSS selects on it (grep). In the browser the button is 20 x 20 at the right of the notice, with the × SVG icon and empty text (shots/02-notice-shown.png). |

## Repro steps (`.factory/repro.md`)

| Check | Result | Observed |
| --- | --- | --- |
| Repro step 4: the region held `button "Close"` | PASS (fixed) | It now holds `button "Close note"`. |
| Repro step 5: `[aria-label="Notifications (F8)"] button` | PASS | `[{label:"Close note", class:"close", text:""}]`, one button for one notice. |
| Repro step 6: closing removes the notice | PASS | 0 `role=alert`/`role=status` after the click. |

## Always true

| Check | Result | Observed |
| --- | --- | --- |
| A. Controls fit in 1600 x 1000, no sideways scroll | PASS | page-check OK on all 8 shots (56 to 58 controls). |
| B. No two fields in different areas share a name | PASS | page-check OK on all shots. Two "Close note" buttons are rows of one list. |
| C. The page throws no error | PASS | page-check found no page error on any shot. No errors in web.log. |
| D. What worked before still works | PASS | Edit-and-undo: `script.json` part 1 name went The problem → Renamed in the browser → The problem (Undo) → Renamed in the browser (Redo). `script.after.json` holds the redone name. `vitest run src/Notices.scene.test.ts`: 6 passed. |
| E. No text left in another language or style | PASS | The change adds no visible text. The name is English, like the rest of the editor. |

## Notes

- `.factory/notes.md` / plan: no "Verify must check:" lines (the plan is empty). The one note (notes panel read as notices panel) is a scope reading; the driven panel is the one in the spec.
- Not verified: the AI voice itself (needs `uv` and the voice model). It is used here only to make a notice appear.

Evidence: proof.webm (40.5 s), shots/01-before-notice.png, 02-notice-shown.png, 03-notice-closed.png, 04-two-notices.png, 05-one-closed.png, 06-renamed.png, 07-undone.png, 08-redone.png, script.after.json
