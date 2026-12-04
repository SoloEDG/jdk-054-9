import { defineConfig } from "vite";

export default defineConfig({
  server: {
    port: 8054,
    strictPort: false,
    host: true,
  },
  preview: {
    port: 8054,
    strictPort: false,
    host: true,
  },
});
