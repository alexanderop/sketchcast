// Three-way merge. Never guess which scene a reorder meant when identities are absent.
const protectedInside = (value: unknown): boolean =>
  Array.isArray(value)
    ? value.some(protectedInside)
    : object(value) &&
      (value["approved"] === true ||
        value["locked"] === true ||
        Object.values(value).some(protectedInside));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
export function regenerate(base: unknown, edited: unknown, generated: unknown) {
  const conflicts: string[] = [];
  function merge(before: unknown, local: unknown, next: unknown, path: string): unknown {
    if (object(local) && (local["approved"] === true || local["locked"] === true)) return local;
    if (next === undefined && protectedInside(local)) {
      conflicts.push(path + " contains protected edits");
      return local;
    }
    if (same(before, next) || same(local, next)) return local;
    if (Array.isArray(before) && Array.isArray(local) && Array.isArray(next)) {
      const arrays = [before, local, next];
      const key = path.endsWith(".items")
        ? "id"
        : path.endsWith(".scenes")
          ? "sceneId"
          : path.endsWith(".parts")
            ? "name"
            : "";
      if (
        key &&
        arrays.every(
          (a) =>
            a.every((v) => object(v) && typeof v[key] === "string") &&
            new Set(a.map((v) => v[key])).size === a.length,
        )
      ) {
        const [a, b, c] = arrays.map(
          (list) => new Map<string, unknown>(list.map((v) => [v[key], v])),
        ) as [Map<string, unknown>, Map<string, unknown>, Map<string, unknown>];
        const keys = (m: Map<string, unknown>) => [...m.keys()];
        const order = same(keys(a), keys(b)) ? c : b;
        if (!same(keys(a), keys(b)) && !same(keys(a), keys(c)) && !same(keys(b), keys(c)))
          conflicts.push(path + " order");
        return [...new Set([...keys(order), ...keys(b), ...keys(c)])]
          .map((id) => merge(a.get(id), b.get(id), c.get(id), path + "[" + id + "]"))
          .filter((v) => v !== undefined);
      }
      if (key && !same(before, local) && !same(before, next)) {
        conflicts.push(path + " needs stable, unique " + key + " values");
        return local;
      }
      if (before.length === local.length && before.length === next.length)
        return before.map((v, i) => merge(v, local[i], next[i], path + "[" + i + "]"));
      if (local.some((v) => object(v) && v["approved"])) {
        conflicts.push(path);
        return local;
      }
    }
    if (object(before) && object(local) && object(next)) {
      return Object.fromEntries(
        [...new Set([...Object.keys(next), ...Object.keys(local)])]
          .map((k) => [k, merge(before[k], local[k], next[k], path + "." + k)])
          .filter(([, v]) => v !== undefined),
      );
    }
    if (same(before, local)) return next;
    conflicts.push(path);
    return local;
  }
  return { value: merge(base, edited, generated, "video"), conflicts };
}
