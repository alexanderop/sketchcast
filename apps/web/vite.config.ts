import ui from "@nuxt/ui/vite";
import vue from "@vitejs/plugin-vue";
import "vite-plus/test/config";
import { defineConfig } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";

const SERVER = `http://127.0.0.1:${process.env.SKETCHCAST_PORT ?? 4184}`;

export default defineConfig({
  root: import.meta.dirname,
  plugins: [
    vue(),
    // Nuxt UI gives the chat panel its message list and prompt. The editor is always dark.
    ui({ colorMode: false, router: false, ui: { colors: { primary: "pink", neutral: "slate" } } }),
  ],
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["src/**/*.test.ts"],
          exclude: ["src/**/*.browser.test.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "browser",
          include: ["src/**/*.browser.test.ts"],
          setupFiles: ["./test/browserSetup.ts"],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: "chromium" }],
            screenshotFailures: false,
          },
        },
      },
    ],
  },
  server: {
    port: Number(process.env.SKETCHCAST_WEB_PORT ?? 4173),
    strictPort: true,
    proxy: {
      "/api": SERVER,
      "/media": SERVER,
      "/rpc": { target: SERVER, ws: true },
    },
  },
});
