# Bombadil editor tests

Run `pnpm install` and `pnpm --filter @sketchcast/scripts exec playwright install chromium`. The workspace pins Bombadil 0.8.0, which bundles native binaries for Apple Silicon and x64/arm64 Linux. Bombadil also needs a locally discoverable Chrome/Chromium.

| Command from repository root | Coverage |
| --- | --- |
| `pnpm test:bombadil` | Runs all five cases sequentially and reports failure if any case fails |
| `pnpm test:bombadil:history` | Rename either part, undo and reload in one editor |
| `pnpm test:bombadil:autosave` | Switch between two scenes while editing, then reload and check both claims |
| `pnpm test:bombadil:redo` | Undo, redo, edit after undo, and verify the abandoned redo branch disappears |
| `pnpm test:bombadil:canvas` | Alternate dragging and resizing two items and check selection, saved geometry, and the rebuilt preview |
| `pnpm test:bombadil:two-tabs` | Edit the same video from two tabs and verify both edits survive |

The suite shares ports 4291 and 4292 with `pnpm scenarios`. Run them separately. Every case starts the real editor and server with a disposable video library. Bombadil chooses commands, Playwright drives the editor, and each case checks its expected result against the editor and saved script. Each starts with a fixed sequence before Bombadil varies the actions. The autosave case issues multiple edits and scene switches before it waits for disk. Each case defaults to 30 seconds. For a longer run use `BOMBADIL_TIME=2m pnpm test:bombadil`.

On a violation, the runner prints the action sequence and assertion difference, and exits with code 2. Bombadil prints the trace path for inspection with `pnpm --filter @sketchcast/scripts exec bombadil browser inspect <trace-path>`.

The two-tab case currently exposes a lost update. After tab one saves part A, saving part B in tab two restores the old name for A on disk. This case is part of the full Bombadil command and stays red until the product is fixed.

To verify the single-tab oracle against a deliberately corrupted undo snapshot, run `BOMBADIL_FAULT=1 pnpm test:bombadil:history`. Only the temporary fixture is modified.
