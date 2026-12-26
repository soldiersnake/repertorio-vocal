import { defineConfig } from "wxt";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  // PostCSS en línea y vacío: Vite deja de buscar configuración en las carpetas padre
  // y no carga el postcss.config.mjs de la web (Tailwind), que no está instalado aquí.
  vite: () => ({ css: { postcss: {} } }),
  manifest: {
    name: "Repertorio Vocal — Estudio",
    description: "Graba tu voz mientras ensayas con un karaoke de YouTube.",
    permissions: ["offscreen", "storage", "tabCapture", "unlimitedStorage"],
    action: { default_title: "Repertorio Vocal — Estudio" },
    commands: {
      _execute_action: {
        suggested_key: { default: "Alt+Shift+E" },
        description: "Abrir o cerrar el Estudio",
      },
      "take-record": {
        suggested_key: { default: "Alt+Shift+R" },
        description: "Grabar o detener la toma",
      },
      "take-pause": {
        suggested_key: { default: "Alt+Shift+P" },
        description: "Pausar o reanudar la toma",
      },
    },
    host_permissions: ["https://www.youtube.com/*"],
    // El codificador MP3 (LAME compilado a WebAssembly, SPEC-05) necesita 'wasm-unsafe-eval'.
    // Solo permite compilar WebAssembly empaquetado en la extensión; no muestra aviso al instalar.
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';",
    },
    minimum_chrome_version: "116",
  },
});
