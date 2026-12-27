import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  base: process.env.GITHUB_ACTIONS ? "/e-sign/" : "/",
  build: {
    rollupOptions: {
      output: {
        // Pustaka besar dipisah agar dimuat hanya saat dibutuhkan dan bisa di-cache terpisah.
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("pdf-lib")) return "vendor-pdf-lib";
          if (id.includes("pdfjs-dist")) return "vendor-pdfjs";
          if (id.includes("docx-preview")) return "vendor-docx";
          if (id.includes("@supabase")) return "vendor-supabase";
          if (id.includes("react-router")) return "vendor-router";
          if (id.includes("/react/") || id.includes("/react-dom/") || id.includes("/scheduler/")) return "vendor-react";
          return undefined;
        },
      },
    },
  },
});
