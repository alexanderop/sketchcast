# Reproduction: Redo stops working after an edit that was not saved

I saw the bug in the real editor. I launched it with `.claude/skills/verify-sketchcast/scripts/launch.sh` (throwaway library, video `verify-demo`) and drove it with agent-browser. After each step I read `$LIBRARY/$VIDEO/script.json`, `.history/` and `.redo/`.

Helpers I used:
```bash
. .verify/run/instance.env
ab() { agent-browser --session "$SESSION" "$@"; }
st(){ echo "title=$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1])).title)' "$LIBRARY/$VIDEO/script.json") hist=$(ls $LIBRARY/$VIDEO/.history 2>/dev/null|wc -l) redo=$(ls $LIBRARY/$VIDEO/.redo 2>/dev/null|wc -l) undoBtn=$(ab is enabled 'button[aria-label=Undo]') redoBtn=$(ab is enabled 'button[aria-label=Redo]')"; }
ab find role button click --name Skip --exact
```
Handles: the title field is `ab click 'button[aria-label="Video settings"]'` and then `ab find role textbox fill "<text>" --name Title --exact`. "What you say" is `ab find role textbox fill "<text>" --name "What you say"`. The claim field is `ab find role textbox click --name Claim`. Save with `ab press Tab`. Close the settings popover with `ab press Escape`, then click `h1`. Undo and Redo are `button[aria-label=Undo]` and `button[aria-label=Redo]`. A sentence that is too long is 40 words: `word word … word.`

## Steps, criterion 1 (a rejected save)
The seed file is not in the server's own format (see criterion 2), so first I made a baseline that the server wrote: title `T1`, then `T2`, then Undo.
1. Set the title to `T3` and press Tab. Press Escape, click `h1`, then click Undo. State: title=T1, hist=2, redo=1, Redo lit.
2. Fill "What you say" with 40 words and press Tab. The header says `not saved: fix the marked fields`. script.json is unchanged. **State: hist=2, redo=0**, and Redo is still lit.
3. Click `h1`, then click Undo. The text goes back to `This is the first sentence.` and the banner goes away. hist=2, redo=0.
4. Click Redo. Nothing happens. The title stays `T1` on screen and on disk. Redo stays lit. No error is shown.

Screenshots: `.verify/shots/05-undo-bad.png`, `01-bad-edit.png`, `02-after-redo.png`.

## Steps, criterion 2 (type a letter and delete it)
1. From the server-written baseline: set the title to `T2`, then Undo. State: title=T1, hist=2, redo=1, Redo lit.
2. `ab find role textbox click --name Claim`, `ab press End`, `ab keyboard type x`, `ab press Backspace`, `ab press Tab`, wait 2.5 s.
3. script.json is byte-identical to before (`cmp` passes). hist=2, **redo=0**, Redo is grey.
4. Redo does nothing. The title stays T1.

Screenshot: `.verify/shots/04-type-delete-clean.png`.

## What happens
Any save the editor sends deletes the redo steps on the server. This includes a save that the server rejects as invalid and a save that leaves the script the same. The editor keeps Redo lit after a rejected save, but the server has nothing left to redo, so clicking Redo does nothing and shows no error.

## What should happen
The redo steps survive a save that does not change the script, whether it was rejected or identical. Redo then brings back the newer title. The redo steps are dropped only when a save writes a different script.

## Where it goes wrong
`apps/server/src/history/ScriptHistory.ts`, in `remember`: `fs.remove(future, { recursive: true, force: true })` deletes `.redo` before the save happens. `settle` then sees that the script did not change and deletes the undo snapshot, so the undo count is correct, but nothing puts `.redo` back. Both callers use this pair: `apps/server/src/editor/Editor.ts:159-161` (`saveScript`) and `apps/server/src/chat/AgentChat.ts:34,57` (chat turns).

The rejected save really reaches the server. The web client's `checkDraft` (`apps/web/src/services/EditorClient.ts:168`) only checks the schema. The word limit is checked on the server in `VideoLibrary.save` (`apps/server/src/video/VideoLibrary.ts:85-89`). That function writes nothing when there are problems, but `remember` has already run by then.

Evidence: after the rejected save in step 2, `.redo` no longer exists, `.history` still has 2 files, and script.json is unchanged.

## Side observation: byte compare
`settle` compares the raw text of the files. The seed `script.json` of the verify library has compact one-line scenes, and the server writes the same data spread over more lines. On the first run, a type-and-delete edit right after undoing to the seed added an undo step (hist 0 → 1) and dropped the redo step, although the content was deep-equal. See the note.
