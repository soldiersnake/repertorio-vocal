import { isMessageFor, type StudioMessage } from "@/lib/messages";
import { STORAGE } from "@/lib/storage-keys";

const OFFSCREEN_PATH = "offscreen.html";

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
  }

  async function closeStudio(tabId: number | undefined): Promise<void> {
    const current = await studioTabId();
    if (tabId !== undefined && current !== null && current !== tabId) return;
    await chrome.storage.session.remove(STORAGE.studioTabId);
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
      case "permission:granted":
        void hasOffscreen().then((open) => {
          if (open) void sendToOffscreen({ target: "offscreen", type: "mic:start" });
        });
        break;
    }
  });

  chrome.tabs.onRemoved.addListener((tabId) => {
    void studioTabId().then((current) => {
      if (current === tabId) void closeStudio(tabId);
    });
  });
});
