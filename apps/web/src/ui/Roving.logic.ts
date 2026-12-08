// A list that is one stop of Tab, such as tabs or a toolbar: its arrows, Home and End move between
// its own buttons. The keys come from a scope of the key table in keys.logic.ts.
import { type Binding, isKey, type Pressed } from "../keys.logic.ts";

export interface RovingKeys {
  readonly next: Binding;
  readonly previous: Binding;
  readonly first: Binding;
  readonly last: Binding;
}

/**
 * The button a key moves to from button `at` of `count`, or `undefined` for a key the list does
 * not take. The arrows go round from one end to the other.
 */
export const rovedTo = (
  keys: RovingKeys,
  pressed: Pressed,
  at: number,
  count: number,
): number | undefined => {
  if (count === 0) return undefined;
  if (isKey(keys.next, pressed)) return at < 0 ? 0 : (at + 1) % count;
  if (isKey(keys.previous, pressed)) return at < 0 ? count - 1 : (at - 1 + count) % count;
  if (isKey(keys.first, pressed)) return 0;
  if (isKey(keys.last, pressed)) return count - 1;
  return undefined;
};
