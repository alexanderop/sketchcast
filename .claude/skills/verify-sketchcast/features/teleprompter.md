# Teleprompter

**Record** on a part in the **Script** outline opens the teleprompter over the editor. It shows the part's sentences in large type, a microphone picker and level bar, and `Space start recording` at the bottom. Space counts in `3`, `2`, `1`, then records with `REC <s> / about <target> s` at the top. The target is the sum of each sentence's draft length plus half a second each.

## Sub-features

- `prompter-open` opens the teleprompter for a part.
- `prompter-count-in` counts in and starts following the sentences.

## How to get to it (user POV)

- The **Record** button under a part's name in the **Script** outline.
- The **Record, N of M sentences recorded** button in the top bar.

## Driving it with agent-browser

Preconditions:

- The baseline from `README.md`, or a video with several sentences.
- The browser has a fake microphone. Headless Chrome has none, so the teleprompter says `The browser could not open a microphone` and Space does nothing. Stop any recording, then reopen the session with Chrome's fake devices:
  `ab close; agent-browser --session "$SESSION" --args "--use-fake-ui-for-media-stream,--use-fake-device-for-media-stream" open "$URL/v/$VIDEO"; ab set viewport 1600 1000`.
  `ab eval 'navigator.mediaDevices.enumerateDevices().then(d=>d.map(x=>x.label).join())'` lists `Fake Default Audio Input`.

- **Open it.** Run `ab find role button click --name "Record" --exact` (the first match is part 1). The part's sentences show and the level bar moves. The snapshot may still list the editor behind it; use a screenshot to see it.
- **Count in.** Run `ab press Space` and take a shot within half a second: a large `3` covers the text. After about 4 s the top shows `REC … / about N s` and the first sentence is lit.
- **Proof.** Before opening it, run `ab eval 'window.__errs=[];addEventListener("error",e=>__errs.push(String(e.message)));addEventListener("unhandledrejection",e=>__errs.push(String(e.reason)));1'`; at the end `ab eval 'JSON.stringify(window.__errs)'` prints `[]`.

## Gotchas

- Escape does not close it during a take. Space stops after the last sentence and saves a take into the library (the throwaway one, never `videos/`). `cleanup.sh` closes the browser, which also ends it.
- Reopening the session for the fake mic stops `agent-browser record`. Record the teleprompter as a second file and join them: `ffmpeg -i part1.webm -i part2.webm -filter_complex "[0:v]scale=1600:1000,setsar=1[a];[1:v]scale=1600:1000,setsar=1[b];[a][b]concat=n=2:v=1:a=0[v]" -map "[v]" -c:v libvpx -b:v 1M -deadline realtime -cpu-used 8 .verify/proof.webm`. Or open the session with the fake-mic args before `record start`.
