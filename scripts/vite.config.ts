import "vite-plus/test/config";
import { defineConfig } from "vite-plus";

// Scenarios drive the real app: the server, the dev server and a browser. One test per file.
export default defineConfig({
  test: {
    environment: "node",
    include: ["scenarios/*.e2e.ts"],
    // Starting two servers and a browser takes seconds, not milliseconds.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
    retry: 0,
  },
});
