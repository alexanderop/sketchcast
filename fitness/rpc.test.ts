import { EditorRpcGroup } from "@sketchcast/contracts/rpc";
import { expect, it } from "vite-plus/test";

import { read, repoFiles } from "./repo.ts";

it("every RPC of the contract is called by the editor", () => {
  const editor = repoFiles("apps/web/src")
    .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
    .filter((file) => !file.startsWith("apps/web/src/services/"))
    .map(read)
    .join("\n");
  const tags = [...EditorRpcGroup.requests.keys()];
  expect(tags.length).toBeGreaterThan(0);
  // An RPC nobody calls is dead code on both sides: remove it from contracts and the server.
  expect(tags.filter((tag) => !editor.includes(`.${tag}(`))).toEqual([]);
});
