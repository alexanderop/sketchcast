# Run 2026-12-07-undo-autosave — report
Session log (raw, with bug reports and summary): sessions/s1-undo-autosave.md. Evidence: evidence/.
Editor: existing processes (web :4173 pid 11079, server :4184 pid 41353); none started or stopped.

Confirmed bugs (details and steps in the log):
- B1 Undo while an edit is still unsaved (<0.6 s after typing, or while "not saved: fix the marked fields") throws the edit away unrecoverably and undoes the previous saved edit instead. Reproduced with part rename, say text (button and Cmd+Z), canvas item removal, invalid code edit.
- B2 Redo while a new edit is unsaved applies the stale redo branch and loses the new edit.
- B3 Reload within ~0.6 s of an edit loses it silently (no unload save/warning handler found).

Observations: two-tab undo overwritten by the other tab's later save, redo deleted (variant of known two-tab lost update); undo stack spans earlier sessions.
Negative: reorder+immediate undo, save-cadence typing, repeated clicks, simultaneous two-tab undo all behaved consistently.
Not covered: monitor drag/resize + undo, timeline moves, scene add/delete + undo, undo during jobs, 50-snapshot eviction.
