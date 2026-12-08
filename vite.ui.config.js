const { defineConfig } = require("vite");
const path = require("path");

module.exports = defineConfig({
  build: {
    emptyOutDir: false,
    minify: false,
    lib: {
      entry: path.resolve(__dirname, "src/ui/app.js"),
      name: "ImageToSliceUiApp",
      formats: ["iife"],
      fileName: () => "ui-app.js"
    },
    outDir: "dist",
    rollupOptions: {
      output: {
        extend: true
      }
    }
  }
});
