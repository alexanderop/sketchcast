import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [vue(), { name: "local-profile-api", configureServer(server) {
    let unavailable = false;
    let saved = "Alex";
    server.middlewares.use("/api/mode", async (req, res) => {
      if (req.method === "GET") { res.end(unavailable ? "503" : "200"); return; }
      let value = "";
      for await (const chunk of req) value += chunk;
      unavailable = value === "503";
      res.end();
    });
    server.middlewares.use("/api/profile", async (req, res) => {
      let value = "";
      for await (const chunk of req) value += chunk;
      if (unavailable) { res.statusCode = 503; res.end(); return; }
      if (req.method === "PUT") saved = value;
      res.end(saved);
    });
  }}]
});
