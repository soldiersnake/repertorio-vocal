import ReactDOM from "react-dom/client";
import type { ContentScriptContext, ShadowRootContentScriptUi } from "#imports";
import "@/assets/tokens.css";
import { isMessageFor } from "@/lib/messages";
import { isWatchPage } from "@/lib/youtube-page";
import { StudioButton } from "./StudioButton";
import { StudioPanel } from "./StudioPanel";
import { studioState, useStudioOpen } from "./studio-state";
import "./style.css";

const CONTROLS_SELECTOR = ".ytp-right-controls";
const CONTROLS_WAIT_MS = 3000;

type Ui = ShadowRootContentScriptUi<ReactDOM.Root>;

function PanelHost({ onClosed }: { onClosed: () => void }) {
  const open = useStudioOpen();
  return open ? <StudioPanel onClosed={onClosed} /> : null;
}

export default defineContentScript({
  matches: ["https://www.youtube.com/*"],
  cssInjectionMode: "ui",

  async main(ctx) {
    let button: Ui | null = null;
    let panel: Ui | null = null;

    function focusButton() {
      button?.shadow.querySelector<HTMLButtonElement>("[data-studio-toggle]")?.focus();
    }

    async function mountReact(
      context: ContentScriptContext,
      name: string,
      anchor: string | Element,
      append: "first" | "last",
      render: (root: ReactDOM.Root) => void,
    ): Promise<Ui> {
      const ui = await createShadowRootUi(context, {
        name,
        position: "inline",
        anchor,
        append,
        onMount(container) {
          const wrapper = document.createElement("div");
          container.append(wrapper);
          const root = ReactDOM.createRoot(wrapper);
          render(root);
          return root;
        },
        onRemove(root) {
          root?.unmount();
        },
      });
      ui.mount();
      return ui;
    }

    async function waitForControls(): Promise<Element | null> {
      const start = Date.now();
      while (Date.now() - start < CONTROLS_WAIT_MS) {
        const controls = document.querySelector(CONTROLS_SELECTOR);
        if (controls) return controls;
        await new Promise<void>((resolve) => ctx.setTimeout(() => resolve(), 200));
      }
      return null;
    }

    async function ensureMounted() {
      if (!button || !button.shadowHost.isConnected) {
        button?.remove();
        const controls = await waitForControls();
        if (ctx.isInvalid || !isWatchPage(new URL(location.href))) return;
        const floating = controls === null;
        button = await mountReact(
          ctx,
          "rv-studio-button",
          controls ?? document.body,
          floating ? "last" : "first",
          (root) => root.render(<StudioButton floating={floating} />),
        );
      }
      if (!panel || !panel.shadowHost.isConnected) {
        panel?.remove();
        panel = await mountReact(ctx, "rv-studio-panel", document.body, "last", (root) =>
          root.render(<PanelHost onClosed={focusButton} />),
        );
      }
    }

    function unmount() {
      studioState.setOpen(false);
      button?.remove();
      panel?.remove();
      button = null;
      panel = null;
    }

    async function sync() {
      if (isWatchPage(new URL(location.href))) await ensureMounted();
      else unmount();
    }

    // Las sincronizaciones van en cola para no montar el botón dos veces.
    let queue: Promise<void> = Promise.resolve();
    function queueSync() {
      queue = queue.then(sync, sync);
    }

    // YouTube es una SPA: WXT avisa de los cambios de URL sin recarga.
    ctx.addEventListener(window, "wxt:locationchange", queueSync);
    // Al terminar una navegación YouTube puede volver a pintar el reproductor.
    ctx.addEventListener(window, "yt-navigate-finish", queueSync);
    ctx.onInvalidated(unmount);

    // Icono de la barra o Alt+Shift+E (vía background): abre o cierra el panel.
    function onMessage(message: unknown) {
      if (isMessageFor(message, "content") && message.type === "action:toggle") studioState.toggle();
    }
    chrome.runtime.onMessage.addListener(onMessage);
    ctx.onInvalidated(() => chrome.runtime.onMessage.removeListener(onMessage));

    queueSync();
    await queue;
  },
});
