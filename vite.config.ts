import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), cloudflare(), tailwindcss()],
  server: {
    host: "0.0.0.0",
    port: 8791,
    strictPort: true,
  },
  preview: {
    host: "0.0.0.0",
    port: 8791,
    strictPort: true,
  },
});
