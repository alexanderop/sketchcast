import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vite-plus/test";

import { read, ROOT } from "./repo.ts";

// The repo's principles: .claude/skills/principle-<name>/SKILL.md, in the format of pstack's.
const DIR = ".claude/skills";
const names = () =>
  readdirSync(join(ROOT, DIR))
    .filter((dir) => dir.startsWith("principle-"))
    .map((dir) => dir.slice("principle-".length))
    .sort();

const field = (text: string, key: string) =>
  new RegExp(`^${key}:\\s*"?(.*?)"?\\s*$`, "m").exec(
    /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? "",
  )?.[1];

it("every principle names itself, says when it applies and how it is enforced", () => {
  expect(names().length).toBeGreaterThan(0);
  const broken = names().flatMap((name) => {
    const text = read(`${DIR}/principle-${name}/SKILL.md`);
    const enforced = field(text, "enforced_by") ?? "";
    return [
      field(text, "name") === `principle-${name}` ? [] : [`${name}: name is not principle-${name}`],
      field(text, "description")?.startsWith("Apply ")
        ? []
        : [`${name}: description starts "Apply when…"`],
      // A principle a tool can check is checked by one. Only what needs judgment says so.
      enforced === "judgment" || existsSync(join(ROOT, enforced))
        ? []
        : [`${name}: enforced_by is "judgment" or a file that exists, not "${enforced}"`],
    ].flat();
  });
  expect(broken).toEqual([]);
});

it("CLAUDE.md lists every principle, and no other", () => {
  const section = read("CLAUDE.md").split("## Principles")[1] ?? "";
  const listed = [...section.matchAll(/^- `([a-z-]+)`:/gm)].map((match) => match[1]).sort();
  expect(listed).toEqual(names());
});
