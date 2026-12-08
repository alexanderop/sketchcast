# Inspector fields

The **Inspector** on the right shows every field of the selected scene, with its limit counted while the user types. A valid value is saved to `script.json` and shows on the picture. A value that breaks a rule is not saved: the field says why and the file keeps the old value.

## Sub-features

- `inspector-edit` saves a changed field and updates the program monitor.
- `inspector-limit` refuses a value over the limit, shows the reason and keeps the file unchanged.
- `inspector-recover` saves again once the value is fixed.

## How to get to it (user POV)

- Click a scene card in the **Script** outline, or a scene clip in the timeline. The **INSPECTOR** tab shows its fields.
- For a statement scene the fields are **What you say**, **Claim** (at most 8 words) and **Small line above**.

## Driving it with agent-browser

Preconditions:

- The baseline from `README.md`. Scene 1 is a statement with claim `One claim.`.
- The tour is closed.
- A helper: `scene1() { node -e 'console.log(JSON.stringify(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).parts[0].scenes[0]))' "$LIBRARY/$VIDEO/script.json"; }`

- **Select scene 1.** Run `ab find text "This is the first sentence." click`. The inspector heading reads `SCENE 1 · STATEMENT`.
- **Valid edit.** Run `ab find label "Claim" fill "Short claim."` and `ab press Tab`. `scene1` prints `"text":"Short claim."`. The program monitor shows `SHORT CLAIM.`.
- **Over the limit.** Run `ab find label "Claim" fill "one two three four five six seven eight nine ten eleven"` and `ab press Tab`. The label counts `11 / 8 words`, a notice says `The statement has 11 words. Use at most 8.`, and the top bar says `not saved: fix the marked fields`. `scene1` still prints `"text":"Short claim."`. Take `ab screenshot "$PWD/.verify/shots/limit.png"`.
- **Fix it.** Run `ab find label "Claim" fill "Fixed claim."` and `ab press Tab`. The notice goes away and `scene1` prints `"text":"Fixed claim."`.

## Gotchas

- The refusal is the correct result for `inspector-limit`. Report it as PASS when the file is unchanged and the reason is shown.
- The picture shows the unsaved draft while the field is invalid. Prove the refusal from `script.json`, not from the picture.
- **Rewrite**, **Shorten**, **Find a source** and **Fix problems** in the inspector call Claude. They are not verifiable in CI.
- Editing **What you say** marks the sentence's voice as edited. With no voice in the throwaway library this changes nothing else.
- A scene card's accessible name holds its nested buttons (`Move scene up`, `Copy scene`, …). `find role button click --name "1 · Statement"` can land on **Copy scene** and add a copy. Click the card's sentence text instead: `ab find text "This is the first sentence." click`.
- The **Video** menu and **All videos** list only the videos the server saw at start. A video copied into `$LIBRARY` later opens by its address: `ab open "$URL/v/<name>"`.
