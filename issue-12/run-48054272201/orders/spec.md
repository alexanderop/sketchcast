## Goal
Let the author set a target length (in seconds) for a video in the video settings. The length tip then uses that target instead of the fixed length of the style.

## Acceptance criteria
1. Open the gear named "Video settings". In the "Video" section there is a number field named "Target length (seconds)". It is empty for a video that has no target. It is fully visible in the 1600 x 1000 window.
2. Type 90 into that field. The value is saved with the video (in `script.json`, as a top-level field). Close and reopen the video, or reload the page: the field still shows 90.
3. Clear the field (or enter 0 or a non-number). The target is removed from the saved script. The field is empty again after a reload.
4. With a target of 90 and a script estimated at about 130 seconds, the tips list shows one length tip. It says the video runs about 40 seconds over the 90-second target, and names the estimate and the target. The estimate is the same one the existing length tips use.
5. With a target set, the fixed-length tip of the style (Short, recap, tutorial, report, other) does not also show. The target replaces it. A script at or under the target shows no length tip, even if it is longer than the style's fixed length (for example a 4-minute target on a 4-minute tutorial or a report).
6. `pnpm video <name> check` on the same script prints the same tip, with the same words and numbers, as the editor shows. Both come from the same code.
7. With no target set, the tips in the editor and in `pnpm video <name> check` are exactly the same as before this change.
8. A script with an invalid target (negative or not a number) is reported by `pnpm video <name> check` as a problem. `pnpm video schema` lists the new field with its unit and an example.
9. Any other tip text the change adds is plain English, like the existing tips.

## Out of scope
- Changing the fixed lengths of the styles, or the way the length is estimated.
- Showing a length meter, a progress bar or the target in the timeline.
- Cutting or changing the script automatically to meet the target.
- Setting the target in minutes, or in any other unit than seconds.
- Warning when a video is much shorter than the target. Only "longer than the target" is asked for.
