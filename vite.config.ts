import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

function clientBuildCommit(): string | null {
  const root = fileURLToPath(new URL(".", import.meta.url));
  try {
    const commit = execFileSync("git", ["rev-parse", "--verify", "HEAD"], {
      cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]
    }).trim();
    if (/^[0-9a-f]{40}$/i.test(commit)) return commit;
  } catch {
    // Source deployed without .git ships the same metadata as the server.
  }
  try {
    const { commit } = JSON.parse(readFileSync(new URL("./build-info.json", import.meta.url), "utf8")) as { commit?: unknown };
    return typeof commit === "string" && /^[0-9a-f]{40}$/i.test(commit) ? commit : null;
  } catch {
    return null;
  }
}

export default defineConfig(({ command }) => ({
  define: { __APP_BUILD_COMMIT__: JSON.stringify(command === "build" ? clientBuildCommit() : null) },
  plugins: [vue()],
  root: ".",
  publicDir: "public",
  optimizeDeps: {
    // Prepare the sheet viewer's lazy libraries before its first dev-server request.
    include: ["pdfjs-dist/legacy/build/pdf.mjs", "jszip"]
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src/client", import.meta.url)),
      "@shared": fileURLToPath(new URL("./src/shared", import.meta.url))
    }
  },
  build: {
    target: ["chrome74", "safari14", "firefox78", "edge88"],
    // Failed native modulepreload requests can remain poisoned across reloads
    // in older WebKit (bug 270357). Native imports keep normal chunk caching
    // and, unlike those preload hints, recover after a network interruption.
    modulePreload: false,
    outDir: "dist/client",
    emptyOutDir: true,
    rollupOptions: {
      input: "index.html"
    },
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // Stable libraries change far less often than app code; pinning
            // them into their own chunk keeps their content hash (and the
            // year-long immutable cache hit) across most releases.
            { name: "vendor", test: /node_modules[\\/](marked|dompurify|socket\.io-client|socket\.io-parser|engine\.io-client|engine\.io-parser|lucide-vue-next|debug|ms)[\\/]/ },
            // All initial modules are needed together. Splitting by every lazy
            // importer's dependency set adds dozens of requests on cold loads.
            { name: "app-features", test: /src[\\/]client[\\/]features[\\/]/, tags: ["$initial"] }
          ]
        }
      }
    }
  },
  server: {
    proxy: {
      "/api": "http://127.0.0.1:3003",
      "/avatars": "http://127.0.0.1:3003",
      "/backgrounds": "http://127.0.0.1:3003",
      "/socket.io": {
        target: "http://127.0.0.1:3003",
        ws: true
      }
    }
  }
}));
