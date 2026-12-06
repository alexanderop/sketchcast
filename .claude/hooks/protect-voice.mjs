// PreToolUse: the voice files are written by the tool and by the owner in the editor, never by hand.
// A clip's facts are heard by Whisper, and voice.json is the owner's choice per sentence.
import { readFileSync } from "node:fs";

const input = JSON.parse(readFileSync(0, "utf8"));
const path = String(input.tool_input?.file_path ?? input.tool_input?.notebook_path ?? "");
const command = String(input.tool_input?.command ?? "");
const PROTECTED =
  /videos\/[^/\s]+\/(voice\/[^/\s]+\.(json|mp3)|recorded\/[^\s]+|voice\.json)(?![\w.])/;
const writes = /(^|[;&|]\s*)(rm|mv|cp|sed -i|tee|truncate)\b|>\s*\S/;

const hit = PROTECTED.test(path) || (writes.test(command) && PROTECTED.test(command));
if (hit) {
  process.stderr.write(
    "Blocked: videos/<name>/voice/, recorded/ and voice.json are written by the tool and the editor. " +
      "To have a clip heard again, ask the owner to delete its .json; to change the voice, change `say` or `pronounce` in script.json.\n",
  );
  process.exit(2);
}
