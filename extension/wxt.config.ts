import { defineConfig } from "wxt";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  manifest: {
    name: "Repertorio Vocal — Estudio",
    description: "Graba tu voz mientras ensayas con un karaoke de YouTube.",
    permissions: ["offscreen", "storage"],
    host_permissions: ["https://www.youtube.com/*"],
    minimum_chrome_version: "116",
  },
});
