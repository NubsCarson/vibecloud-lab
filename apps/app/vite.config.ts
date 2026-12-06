import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const apiTarget = process.env.VIBECLOUD_API_ORIGIN ?? "http://127.0.0.1:4326";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5174,
    proxy: {
      "/api": {
        target: apiTarget,
        changeOrigin: false,
      },
      "/v8": {
        target: apiTarget,
        changeOrigin: false,
      },
    },
  },
});
