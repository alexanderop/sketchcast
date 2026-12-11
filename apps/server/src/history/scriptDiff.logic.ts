import type { ScriptEdit } from "@sketchcast/contracts/state";

// What changed between two versions of a script, field by field. Scenes are counted across all
// parts; an item, a block or a node is matched by its id, so a reordered list reads as moves of
// the few things that moved and not as a rewrite of all of them.

type Json = unknown;
type Segment = { readonly key: string } | { readonly id: string } | { readonly index: number };

const LONGEST = 48;

// The script's JSON, or undefined for a text that does not parse, as in the middle of a write.
export const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const isRecord = (value: Json): value is Record<string, Json> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const same = (a: Json, b: Json) => JSON.stringify(a) === JSON.stringify(b);

const idOf = (value: Json) =>
  isRecord(value) && typeof value.id === "string" ? value.id : undefined;

const keyed = (list: ReadonlyArray<Json>) =>
  list.length > 0 && list.every((each) => idOf(each) !== undefined);

// A value short enough for a receipt or the chat: JSON, cut at a few dozen characters.
export const compact = (value: Json): string => {
  const text = JSON.stringify(value) ?? "null";
  return text.length > LONGEST ? `${text.slice(0, LONGEST - 1)}…` : text;
};

const pathOf = (segments: ReadonlyArray<Segment>) =>
  segments
    .map((segment, n) =>
      "key" in segment
        ? `${n === 0 ? "" : "."}${segment.key}`
        : "id" in segment
          ? `[${segment.id}]`
          : `[${segment.index}]`,
    )
    .join("");

const KINDS: Readonly<Record<string, string>> = { items: "item", blocks: "block" };

// The element on the picture that shows a field: an item or a block by its id, a node of a
// sketch, the thing a move acts on, or the scene's own field (`text`, `kicker`, `verdict`).
// A sentence has no element of its own.
const markOf = (scene: Json, segments: ReadonlyArray<Segment>): string | undefined => {
  const [first, second, third, fourth] = segments;
  if (first === undefined || !("key" in first)) return undefined;
  if (second !== undefined && "id" in second) {
    const kind = KINDS[first.key];
    if (kind !== undefined) return `${kind}:${second.id}`;
    if (first.key === "nodes") return `node:${second.id}`;
    return undefined;
  }
  if (first.key === "steps") {
    if (third !== undefined && "key" in third && third.key === "moves") {
      const step = second !== undefined && "index" in second ? second.index : -1;
      const move = fourth !== undefined && "index" in fourth ? fourth.index : -1;
      const steps = isRecord(scene) && Array.isArray(scene.steps) ? scene.steps : [];
      const moves = isRecord(steps[step]) ? steps[step].moves : undefined;
      const on = Array.isArray(moves) && isRecord(moves[move]) ? moves[move].on : undefined;
      if (typeof on !== "string") return undefined;
      return isRecord(scene) && scene.type === "canvas" ? `item:${on}` : `block:${on}`;
    }
    return undefined;
  }
  if (first.key === "say" || first.key === "type" || first.key === "into") return undefined;
  return first.key;
};

const walk = (
  before: Json,
  after: Json,
  segments: ReadonlyArray<Segment>,
  found: (segments: ReadonlyArray<Segment>, before: Json, after: Json) => void,
): void => {
  if (same(before, after)) return;
  if (isRecord(before) && isRecord(after)) {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
    for (const key of keys) walk(before[key], after[key], [...segments, { key }], found);
    return;
  }
  if (Array.isArray(before) && Array.isArray(after)) {
    if (keyed(before) && keyed(after)) {
      const old = new Map(before.map((each) => [idOf(each), each] as const));
      const ids = new Set(after.map(idOf));
      for (const each of after)
        walk(old.get(idOf(each)), each, [...segments, { id: idOf(each) ?? "" }], found);
      for (const each of before)
        if (!ids.has(idOf(each))) found([...segments, { id: idOf(each) ?? "" }], each, undefined);
      return;
    }
    const objects = [...before, ...after].some((each) => isRecord(each) || Array.isArray(each));
    if (objects) {
      const length = Math.max(before.length, after.length);
      for (let index = 0; index < length; index++)
        walk(before[index], after[index], [...segments, { index }], found);
      return;
    }
  }
  found(segments, before, after);
};

const editOf = (
  scene: number | undefined,
  owner: Json,
  segments: ReadonlyArray<Segment>,
  before: Json,
  after: Json,
): ScriptEdit => {
  const mark = scene === undefined ? undefined : markOf(owner, segments);
  return {
    ...(scene === undefined ? {} : { scene }),
    path: pathOf(segments),
    ...(mark === undefined ? {} : { mark }),
    ...(before === undefined ? {} : { before: compact(before) }),
    ...(after === undefined ? {} : { after: compact(after) }),
  };
};

const scenesOf = (video: Json): ReadonlyArray<Json> =>
  isRecord(video) && Array.isArray(video.parts)
    ? video.parts.flatMap((part) =>
        isRecord(part) && Array.isArray(part.scenes) ? (part.scenes as ReadonlyArray<Json>) : [],
      )
    : [];

const typeOf = (scene: Json) => (isRecord(scene) ? scene.type : undefined);

const diffScene = (index: number, before: Json, after: Json): ReadonlyArray<ScriptEdit> => {
  if (before === undefined || after === undefined || typeOf(before) !== typeOf(after)) {
    return [
      editOf(
        index,
        after,
        [],
        before === undefined ? undefined : typeOf(before),
        after === undefined ? undefined : typeOf(after),
      ),
    ];
  }
  const edits: Array<ScriptEdit> = [];
  walk(before, after, [], (segments, was, now) =>
    // A move of a step that was removed still names what it acted on: look in the old scene.
    edits.push(editOf(index, now === undefined ? before : after, segments, was, now)),
  );
  return edits;
};

// Every field that differs between two scripts. Scenes that only shifted, because one was added
// or removed before them, are matched to their old selves.
export const diffScripts = (before: Json, after: Json): ReadonlyArray<ScriptEdit> => {
  const edits: Array<ScriptEdit> = [];
  const video = (value: Json) => (isRecord(value) ? value : {});
  const { parts: oldParts, ...oldRest } = video(before);
  const { parts: newParts, ...newRest } = video(after);
  walk(oldRest, newRest, [], (segments, was, now) =>
    edits.push(editOf(undefined, undefined, segments, was, now)),
  );
  const names = (parts: Json): ReadonlyArray<Json> =>
    Array.isArray(parts) ? parts.map((part) => (isRecord(part) ? part.name : undefined)) : [];
  const [oldNames, newNames] = [names(oldParts), names(newParts)];
  for (let index = 0; index < Math.max(oldNames.length, newNames.length); index++)
    walk(
      oldNames[index],
      newNames[index],
      [{ key: "parts" }, { index }, { key: "name" }],
      (segments, was, now) => edits.push(editOf(undefined, undefined, segments, was, now)),
    );
  const old = scenesOf(before);
  const now = scenesOf(after);
  let start = 0;
  while (start < old.length && start < now.length && same(old[start], now[start])) start++;
  let end = 0;
  while (
    end < old.length - start &&
    end < now.length - start &&
    same(old[old.length - 1 - end], now[now.length - 1 - end])
  )
    end++;
  const oldMiddle = old.slice(start, old.length - end);
  const newMiddle = now.slice(start, now.length - end);
  const paired = Math.min(oldMiddle.length, newMiddle.length);
  // With one scene added or removed in the middle, the scenes around it are paired by place.
  for (let n = 0; n < paired; n++) edits.push(...diffScene(start + n, oldMiddle[n], newMiddle[n]));
  for (let n = paired; n < newMiddle.length; n++)
    edits.push(...diffScene(start + n, undefined, newMiddle[n]));
  for (let n = paired; n < oldMiddle.length; n++)
    edits.push(...diffScene(start + n, oldMiddle[n], undefined));
  return edits;
};

// One line per edit, for a receipt or the chat: `scene 2 items[a].text: "Old" → "New"`.
export const editLine = (edit: ScriptEdit) => {
  const where = edit.scene === undefined ? "video" : `scene ${edit.scene + 1}`;
  const field = edit.path === "" ? "" : ` ${edit.path}`;
  const change =
    edit.before === undefined
      ? `added ${edit.after ?? ""}`
      : edit.after === undefined
        ? `removed ${edit.before}`
        : `${edit.before} → ${edit.after}`;
  return `${where}${field}: ${change}`;
};

// The edits between two texts of a script. A text that does not parse gives none.
export const editsBetween = (before: string, after: string): ReadonlyArray<ScriptEdit> => {
  const [was, now] = [parsed(before), parsed(after)];
  return was === undefined || now === undefined ? [] : diffScripts(was, now);
};
