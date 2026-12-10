# Notices

The notices panel is the region `Notifications (F8)` at the top of the canvas. A job that ends (done or failed) shows a notice there with a title, a detail line and an × button named `Close note`. A failed notice stays until the user closes it. A done notice leaves by itself after a while.

## Sub-features

- `notice-show`: a job's result appears as a notice (`role=alert`).
- `notice-close`: the × button (`Close note`) removes its own notice.

## How to get to it (user POV)

- Start a job that ends, such as **AI voice** in the header. In CI it fails at once because `uv` and the voice model are missing, which shows a failed notice.
- Press the × on a notice to close it.

## Driving it with agent-browser

Preconditions:

- The baseline from `README.md`. The tour is closed (`ab find role button click --name Skip --exact`).

- **Show a notice.** Run `ab find role button click --name "AI voice, 0 of 2 sentences have a voice, next step"` and `ab wait 3000`. `ab snapshot -i` shows `region "Notifications (F8)"` holding `button "Close note"`. The notice reads `The AI voice failed` / `spawnSync uv ENOENT`.
- **Show two.** Click **AI voice** again and wait. The region holds 2 `role=alert` and 2 buttons named `Close note`.
- **Count them.** `ab eval 'document.querySelectorAll("[aria-label=\"Notifications (F8)\"] [role=alert]").length'`.
- **Close one.** Run `ab find role button click --name "Close note" --exact` (or `ab click '[aria-label="Notifications (F8)"] button[aria-label="Close note"]'` when there are several). The count drops by one.

## Gotchas

- The notice text is not saved to `script.json`. The side effect to check is the count of `role=alert` in the region.
- Wait about 3 s after starting the job; the failed notice does not appear at once.
