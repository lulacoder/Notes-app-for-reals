import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    include: ["tests/**/*.test.{ts,tsx}"],
    environment: "node",
    maxWorkers: 1,
    testTimeout: 30000,
    // Lets tests stand in for next/headers inside the auth bridge.
    server: { deps: { inline: ["@convex-dev/better-auth"] } },
  },
});
