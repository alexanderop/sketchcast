# sketchcast

One script file in, a narrated explainer video out. Code cards, hand-drawn diagrams and your own voice.

```bash
pnpm install
pnpm video showcase render # videos/showcase/out/showcase.mp4, the walkthrough
pnpm editor                # http://localhost:4173
```

## Starting a new video

In **+ New video**, enter an idea or article link. Choose **Brainstorm first** to explore the storyboard together, **Draft right away** for a complete script, or **Start blank** to write it yourself. A reference video can give the model context about the topic. The model chooses the structure, visuals and pacing around your brief.

For terminal work, see [Sketchcast’s visual language and tools](docs/authoring.md).

## How it works

```
script.json  ->  voice  ->  timing  ->  scenes (HTML)  ->  render  ->  mp4
```

1. You or an agent write `videos/<name>/script.json`: parts, scenes, one sentence each.
2. An AI clone of your voice reads every sentence, so you can hear the pacing.
3. Each scene is made as long as its sentence. The picture follows the voice.
4. [HyperFrames](https://hyperframes.heygen.com) renders the scenes to video.

## Recording your own voice

1. `pnpm editor` and open http://localhost:4173.
2. Press **Start recording**. The booth opens on the first part that is not your voice yet.
3. Check the level bar reaches the green zone when you speak. Press `L` to hear the part first.
4. Press `Space`, read the whole part in one go, and press `Space` again.
5. Whisper finds each sentence in your take and cuts it out. Play each one back in the review.
6. `Enter` keeps the take and moves to the next part. `Space` records again. `Backspace` throws the take away and brings back what was there before.

| Key | In the booth |
| --- | --- |
| `Space` | Start, stop, or record again |
| `Enter` | Keep the take and go to the next part |
| `Backspace` | Discard the take |
| `←` `→` | Switch part |
| `L` | Hear the part in its current voice |
| `+` `-` | Text size |
| `Esc` | Close |

The bright sentence follows your voice: it moves on when you pause after a sentence, and it learns your pace as you go. It only listens to the microphone level, so nothing leaves your machine. Press `↓` or `↑` while recording if it is ever on the wrong sentence.

A sentence that was not found keeps its old voice. Editing a sentence sends it back to the AI draft.

## The voice timeline

Under the preview is a timeline with one clip per sentence: green is your recording, pink is the AI draft. A small corner on a clip means both versions exist.

Click a clip to:

- play your recording and the AI draft one after the other
- choose which one the video uses
- delete your recording of that sentence
- record its part again

The timeline shows the video as it would render now. When it differs from the preview, the preview is marked "Out of date"; press **Render preview**.

## Editing by hand

The editor is laid out like a video editor: the script on the left, the program monitor in the middle, the inspector on the right, and the timeline docked along the bottom.

**The program monitor** plays the video live, as the script stands now: picture, voice and sound effects, with no render. Scrub the playhead and the picture follows.

**Edit on the picture.** While it stands still:

- click anything to select it; its field opens in the inspector
- double-click text to change it right there: a claim, a keyword, a verdict, a label, a diagram node, a line of code, a list item, a terminal line, a file in a tree, a bar's label
- click a screenshot and drag to set its zoom region
- option-click a line of code to keep it bright

**The inspector** has every field of the selected scene, with its limit counted while you type. A scene made of blocks has a control for each piece and each move: add a terminal or a chart with one click, pick what a block does in a sentence from a list, choose the lines to highlight. You never write JSON.

**The timeline** has three tracks: scenes as picture cards, your voice and the AI draft as waveforms, and the sound effects. Drag a scene sideways to move it anywhere in the video; a pink line shows where it lands. Drag the edge above the timeline to resize it.

**The outline** adds, copies, moves and deletes scenes. `+ Scene` offers the starting points: code, screenshot, recording, before and after, code that changes, terminal, numbers, files, statement, keyword, diagram.

**Video settings** (under the title) holds the title, the sound effects switch, the music volume and how the AI voice says a word. **Thumbnail and Short** makes the thumbnail from a few words and cuts a vertical Short of any part.

A recording scene has a slider under a preview of the recording: drag it to choose where the recording starts.

**16:9 / 9:16 Short** above the monitor switches the live picture between the wide video and the same scenes laid out as a vertical Short, with its title and captions. Everything stays editable in both.

**Film yourself for this scene**, in a recording scene, opens the camera and the microphone. When you stop, the footage becomes the scene, keeps its own sound and gets your sentence as a caption. That is how a talking-to-the-camera Short is made.

**Review** cannot change a file: it runs without the editing tools, lists what it would fix and waits for you to pick. It asks Claude to look at the whole video as a critic, and **Music** puts one track quietly under it.

| Key | Does |
| --- | --- |
| `Space` | Play and pause |
| `←` `→` | One frame back or forward (`Shift`: ten) |
| `↑` `↓` | Previous or next scene |
| `Home` `End` | Start or end |
| `⌘Z` `⇧⌘Z` | Undo and redo |

A change that breaks a rule is not saved: the field shows why, and the file on disk stays valid. Undo covers every change, whether you, the chat or an agent in a terminal made it. The editor reloads when `script.json` changes on disk, unless you are in the middle of an edit.

**Render** makes the real MP4 for a last look. You only need it before exporting.

## Asking for changes

**Ask Claude** opens a chat panel. Type what you want changed, for example "make the first part shorter" or "add a scene about forms". The request runs with the Claude Code command on your machine, on your own subscription, and edits the script of the open video.

- You see what the agent does while it works: which files it read and edited, and that it ran the script check.
- When the script changed, new sentences get an AI voice and the preview is marked out of date.
- **Undo last change** puts the script back. Every change keeps a copy in `videos/<name>/.history/`.
- Follow-up messages continue the same conversation. **New chat** starts a fresh one.
- Each answer shows what it would cost at API prices, so you can see what a request uses.

It needs the `claude` command installed and signed in. The agent may read and edit files in this repo, run `pnpm video`, and take screenshots with `agent-browser`; nothing else runs without you. The editor's server only listens on this machine.

## Exporting

**Export MP4** in the editor renders the video if the preview is out of date and saves it to your downloads under the video's title. The same file is at `videos/<name>/out/<name>.mp4`.

## Animate a scene with TypeScript

Choose **+ Scene → Animated flow** or **Animated meter** in the editor. In the Inspector, pick the word that triggers each move. Adding a delay keeps the word cue. Dragging the move on the timeline switches it to a fixed time in the sentence.

To start from code, use a fresh project name and Node 26.

```bash
pnpm video motion-demo motion
node videos/motion-demo/motion.ts --apply
pnpm video motion-demo stills
pnpm editor
```

Edit `motion.ts` in your code editor. Run it without flags to validate and write `motion.preview.json`. Use `--apply` for the first generation, then `--merge` to preserve visual edits. An explicit `--apply` replaces the script and resets the merge baseline. See [the editing workflow](docs/authoring.md#directing-a-shot) and [the narrated tour source](videos/studio-tour/motion.ts). The editor loads ordinary canvas layers. It never executes project TypeScript.

The [animation helpers](packages/core/src/motion.ts) compose ordinary moves. For example, use the following imports and scene in the generated file.

```ts
import { canvas, card, enter, onWord, say, sequence, tween } from "../../packages/core/src/motion.ts";

const demo = canvas(
  [card("job", "Build", [0.1, 0.4, 0.25, 0.2])],
  say(
    "Build the change, then send it for review.",
    onWord("build", enter("job", "zoom")),
    onWord("send", sequence(tween("job", { x: 0.65 }), tween("job", { color: "good" }))),
  ),
);
```

- Coordinates are fractions of the frame in left, top, width, height order.
- Use `onWord("go#2", ...)` for the second “go”. Before narration is available, timing follows the word’s position in the sentence. After alignment, it follows the actual take. Run `pnpm video motion-demo check` to catch missing cues.
- Wrap a group with `onWord`. Use `parallel` for simultaneous moves, `sequence` for consecutive ones, and `stagger(0.15, ...)` for overlapping starts. Durations are in seconds.
- `flow` arranges two to four cards. `send` draws a connector and moves a dot along it. `meter` animates a value against a threshold. Each layer stays independently editable.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm video schema` | Every scene type, block and move with a working example. Agents read this first |
| `pnpm video <name> check` | Validate the script against the format rules, then print the critic's advice |
| `pnpm video <name> stills` | One frame per scene, without making any voice |
| `pnpm video <name> publish` | Subtitles (`.srt`) and chapters for YouTube |
| `pnpm video <name> thumbnail` | `out/thumbnail.png` at 1280 x 720 |
| `pnpm video <name> short --part 2` | A vertical 9:16 Short of one part (or of the whole video) with captions |
| `pnpm video <name> voice` | Generate the AI voice for sentences without one. `--verify` transcribes every clip |
| `pnpm video <name> build` | Check, voice, write the HyperFrames project, run its checks |
| `pnpm video <name> snapshot` | Build, then save one frame per scene |
| `pnpm video <name> render` | Build, then render the MP4 |
| `pnpm editor` | The editor with the teleprompter |
| `pnpm check` | Every check for the tool itself: format, lint, unused code, typecheck, tests |
| `pnpm test:bombadil` | [Property tests for autosave, history, canvas edits and concurrent tabs](scripts/bombadil/README.md) |
| `pnpm scenarios` | Tests that drive the real editor in a browser |

## You need

- Node 26 or later and pnpm
- `ffmpeg`
- [`uv`](https://docs.astral.sh/uv/) for the voice model and Whisper
- A voice sample in `voice/`. See `voice/README.md`
- [Claude Code](https://claude.com/claude-code) for the chat panel (optional)

See `CLAUDE.md` for the script format and the rules.
