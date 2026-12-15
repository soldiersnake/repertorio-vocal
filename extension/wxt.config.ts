import { defineConfig } from "wxt";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  // PostCSS en línea y vacío: Vite deja de buscar configuración en las carpetas padre
  // y no carga el postcss.config.mjs de la web (Tailwind), que no está instalado aquí.
  vite: () => ({ css: { postcss: {} } }),
  manifest: {
    name: "Repertorio Vocal — Estudio",
    description: "Graba tu voz mientras ensayas con un karaoke de YouTube.",
    permissions: ["offscreen", "storage"],
    host_permissions: ["https://www.youtube.com/*"],
    minimum_chrome_version: "116",
  },
});
