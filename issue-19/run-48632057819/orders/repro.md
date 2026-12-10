# Reproduction: notice × button is named "Close"

## Steps
1. `.claude/skills/verify-sketchcast/scripts/launch.sh`. Then `. .verify/run/instance.env; ab() { agent-browser --session "$SESSION" "$@"; }`
2. `ab find role button click --name Skip --exact` to close the welcome tour.
3. Make a notice appear. Start a job that fails on the CI machine: `ab find role button click --name "AI voice, 0 of 2 sentences have a voice, next step"`, then `ab wait 3000`. The voice model and `uv` are missing, so a failed notice "The AI voice failed / spawnSync uv ENOENT" appears in the region "Notifications (F8)".
4. `ab snapshot -i`. The region holds `button "Close"`.
5. `ab eval` over `[aria-label="Notifications (F8)"] button` gives `[{label:"Close", class:"close", text:""}]`. It is one button, for the one notice.
6. `ab find role button click --name Close --exact` removes the notice. After that, the region holds 0 notices (`role=alert`/`role=status`). Closing works today, so criterion 3 is a check that nothing breaks.
7. `.claude/skills/verify-sketchcast/scripts/cleanup.sh`.

Screenshot: `.verify/shots/01-notice-close-named-close.png` (page-check OK, 57 controls at 1600x1000).

## What happens
The × button of each notice has the accessible name "Close". It does not say what it closes. A role query for a button named "Close note" finds nothing.

## What should happen
The button's accessible name is "Close note", with one such button per notice. No button in the notices panel is named only "Close". The look does not change: same icon, no visible text. Clicking the button still removes its notice.

## Where it goes wrong
`apps/web/src/Notices.ts:263`: `.attrs({ type: "button", "aria-label": "Close" })` on the `.close` button. The icon is an `aria-hidden` SVG (lines 270-276), so the aria-label alone sets the name. Tests or cases may assert the old name. Search `apps/web/src` for `"Close"` near Notices tests (for example `Notices.cases.ts` and the Notices tests) when you change it.

## How to trigger a notice for the next station
The AI voice job fails at once on a machine without `uv`, and the failed notice stays until it is closed. That makes it a reliable way to show a notice. A done notice would leave after a while by itself.
