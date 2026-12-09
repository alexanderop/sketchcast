import { existsSync } from "node:fs";
import { join } from "node:path";

import type { Files } from "./files.ts";

export const folderFiles = (dir: string): Files => ({
  has: (path) => existsSync(join(dir, path)),
});
