import { isMessageFor, SHORTCUT_COMMANDS, type StudioMessage } from "@/lib/messages";
import { STORAGE } from "@/lib/storage-keys";
import { isWatchPage } from "@/lib/youtube-page";

const OFFSCREEN_PATH = "offscreen.html";
const HINT_MS = 4000;
const NOT_ENABLED_MESSAGE =
  "Para grabar el karaoke en esta pestaña, pulsa una vez el icono de Repertorio Vocal en la barra de Chrome (o Alt+Shift+E).";

export default defineBackground(() => {
  // El content script necesita leer storage.session (marca de auriculares);
  // por defecto solo lo ven los contextos de la extensión.
  void chrome.storage.session.setAccessLevel({ accessLevel: "TRUSTED_AND_UNTRUSTED_CONTEXTS" });

  let creating: Promise<void> | null = null;

  async function hasOffscreen(): Promise<boolean> {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    });
    return contexts.length > 0;
  }

  async function ensureOffscreen(): Promise<void> {
    if (await hasOffscreen()) return;
    creating ??= chrome.offscreen
      .createDocument({
        url: OFFSCREEN_PATH,
        reasons: [chrome.offscreen.Reason.USER_MEDIA],
        justification: "Medir y grabar la entrada de audio elegida por el usuario.",
      })
      .finally(() => {
        creating = null;
      });
    await creating;
  }

  async function closeOffscreen(): Promise<void> {
    if (await hasOffscreen()) await chrome.offscreen.closeDocument();
  }

  async function studioTabId(): Promise<number | null> {
    const stored = await chrome.storage.session.get(STORAGE.studioTabId);
    const value: unknown = stored[STORAGE.studioTabId];
    return typeof value === "number" ? value : null;
  }

  async function captureTabId(): Promise<number | null> {
    const stored = await chrome.storage.session.get(STORAGE.captureTabId);
    const value: unknown = stored[STORAGE.captureTabId];
    return typeof value === "number" ? value : null;
  }

  /**
   * Chrome solo entrega el audio de una pestaña si el usuario invocó la extensión en ella
   * (icono o atajo). No se lleva la cuenta de eso: se intenta y, si Chrome lo rechaza,
   * el panel explica cómo habilitarlo (SPEC-03 §3).
   */
  async function startCapture(tabId: number): Promise<void> {
    if ((await captureTabId()) === tabId) return;
    let streamId: string;
    try {
      streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId });
    } catch {
      await sendToTab(tabId, {
        target: "content",
        type: "capture:status",
        state: "no-habilitada",
        message: NOT_ENABLED_MESSAGE,
      });
      return;
    }
    await chrome.storage.session.set({ [STORAGE.captureTabId]: tabId });
    await sendToOffscreen({ target: "offscreen", type: "capture:start", streamId });
  }

  async function showHint(tabId: number): Promise<void> {
    await chrome.action.setBadgeText({ tabId, text: "?" });
    await chrome.action.setTitle({ tabId, title: "Abre un video de YouTube y pulsa de nuevo el icono." });
    setTimeout(() => {
      void chrome.action.setBadgeText({ tabId, text: "" });
      void chrome.action.setTitle({ tabId, title: "Repertorio Vocal — Estudio" });
    }, HINT_MS);
  }

  async function sendToOffscreen(message: StudioMessage): Promise<void> {
    await chrome.runtime.sendMessage(message);
  }

  async function sendToTab(tabId: number, message: StudioMessage): Promise<void> {
    try {
      await chrome.tabs.sendMessage(tabId, message);
    } catch {
      // La pestaña se cerró o recargó: el panel ya no existe.
    }
  }

  async function openStudio(tabId: number): Promise<void> {
    const previous = await studioTabId();
    if (previous !== null && previous !== tabId) {
      await sendToTab(previous, { target: "content", type: "studio:closed" });
    }
    await chrome.storage.session.set({ [STORAGE.studioTabId]: tabId });
    await ensureOffscreen();
    await sendToOffscreen({ target: "offscreen", type: "mic:start" });
    await startCapture(tabId);
  }

  async function closeStudio(tabId: number | undefined): Promise<void> {
    const current = await studioTabId();
    if (tabId !== undefined && current !== null && current !== tabId) return;
    await chrome.storage.session.remove([STORAGE.studioTabId, STORAGE.captureTabId]);
    await closeOffscreen();
  }

  chrome.runtime.onMessage.addListener((message: unknown, sender) => {
    // Del offscreen hacia el panel: se reenvía a la pestaña del Estudio.
    if (isMessageFor(message, "content") && sender.url?.endsWith(`/${OFFSCREEN_PATH}`)) {
      void studioTabId().then((tabId) => {
        if (tabId !== null) void sendToTab(tabId, message);
      });
      return;
    }
    if (!isMessageFor(message, "background")) return;

    switch (message.type) {
      case "studio:open":
        if (sender.tab?.id !== undefined) void openStudio(sender.tab.id);
        break;
      case "studio:close":
        void closeStudio(sender.tab?.id);
        break;
      case "permission:open":
        void chrome.tabs.create({ url: chrome.runtime.getURL("/permiso.html") });
        break;
      case "take:download": {
        // La descarga se prepara en una página de la extensión, en segundo plano (SPEC-04 G9):
        // descarga el archivo y se cierra sola. Validado en Chrome real (Paso 1).
        const params = new URLSearchParams({ toma: message.id, formato: message.format });
        void chrome.tabs.create({ url: chrome.runtime.getURL(`/descargar.html?${params}`), active: false });
        break;
      }
      case "download:done":
        // La página de descarga marcó la toma como «Descargada»: que el panel refresque la lista.
        void studioTabId().then((tabId) => {
          if (tabId !== null) void sendToTab(tabId, { target: "content", type: "takes:changed" });
        });
        break;
      case "permission:granted":
        void hasOffscreen().then((open) => {
          if (open) void sendToOffscreen({ target: "offscreen", type: "mic:start" });
        });
        break;
    }
  });

  // Icono de la barra o Alt+Shift+E: abre/cierra el panel y habilita la captura de la pestaña.
  chrome.action.onClicked.addListener((tab) => {
    const tabId = tab.id;
    if (tabId === undefined) return;
    const url = tab.url ? new URL(tab.url) : null;
    if (!url || !isWatchPage(url)) {
      void showHint(tabId);
      return;
    }
    void (async () => {
      const studio = await studioTabId();
      const capturing = (await captureTabId()) === tabId;
      // Panel abierto pero sin captura: el clic sirve para habilitarla, no para cerrar.
      if (studio === tabId && !capturing) {
        await startCapture(tabId);
        return;
      }
      await sendToTab(tabId, { target: "content", type: "action:toggle" });
    })();
  });

  // Atajos de la toma (Alt+Shift+R / Alt+Shift+P, cambiables en chrome://extensions/shortcuts):
  // llegan al panel abierto, esté donde esté el foco de la página.
  chrome.commands.onCommand.addListener((command) => {
    const action = SHORTCUT_COMMANDS[command];
    if (!action) return;
    void studioTabId().then((tabId) => {
      if (tabId !== null) void sendToTab(tabId, { target: "content", type: "take:shortcut", action });
    });
  });

  chrome.tabs.onRemoved.addListener((tabId) => {
    void studioTabId().then((current) => {
      if (current === tabId) void closeStudio(tabId);
    });
  });
});
