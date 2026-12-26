import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        // Libraries needed up front, apart from the app so browsers can keep them across releases.
        manualChunks: {
          react: ["react", "react-dom", "react-router"],
          aws: ["aws-amplify", "aws-amplify/auth", "aws-amplify/utils"],
          ui: ["@headlessui/react", "motion/react"]
        }
      }
    }
  }
});
