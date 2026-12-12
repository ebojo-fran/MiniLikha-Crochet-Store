import { defineConfig } from "vite";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { cpSync, existsSync } from "node:fs";

const __dirname = dirname(fileURLToPath(import.meta.url));

function copyAssetsPlugin() {
  return {
    name: "copy-minilikha-assets",
    closeBundle() {
      const src = resolve(__dirname, "assets");
      const dest = resolve(__dirname, "dist", "assets");
      if (existsSync(src)) {
        cpSync(src, dest, { recursive: true });
      }
    },
  };
}

export default defineConfig({
  plugins: [copyAssetsPlugin()],
  build: {
    outDir: "dist",
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        catalog: resolve(__dirname, "catalog/catalog.html"),
        product: resolve(__dirname, "individual-product/individual-product.html"),
        login: resolve(__dirname, "login/login.html"),
        cart: resolve(__dirname, "cart/cart.html"),
        checkout: resolve(__dirname, "checkout/checkout.html"),
        profile: resolve(__dirname, "profile/profile.html"),
        tracking: resolve(__dirname, "tracking/tracking.html"),
        about: resolve(__dirname, "about/about.html"),
      },
    },
  },
});
