## Why
A screen reader called the × button on each notice just "Close", which does not say what it closes. The fix changes the button's accessible name to "Close note". It does not change how the button looks.

## What changed
- The × button on each notice now has the aria-label "Close note". The icon stays hidden from screen readers, so this label is still the only thing that names the button.
- The notices scene test now clicks the button by the name "Close note", so it checks that the notice still closes. It also checks that no button in the panel is named just "Close".

## Scope
This change covers only the close button of a notice in the notices panel. The spec puts every other button out of scope: "Any other button or label in the app, including the text "Close" button in the editor." So the editor's text "Close" button keeps its name.

## Blast Radius
Only the accessible name changed. The class, icon, size, place and click handler are the same, so the look and the closing behavior stay as they were. No other test, script or skill finds this button by the name "Close".

This was a two-line change, so I wrote it myself and did not hand it to a delegate. I followed TDD: I wrote the new test first, and it failed because a button named "Close" was still there. After the fix it passed, and `pnpm check` passed in full. The change adds no comments.
