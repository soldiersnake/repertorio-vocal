import { useSyncExternalStore } from "react";

/** Estado abierto/cerrado del panel, compartido entre el botón y el panel (dos UIs separadas). */
let open = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export const studioState = {
  isOpen: () => open,
  setOpen(next: boolean) {
    if (open === next) return;
    open = next;
    emit();
  },
  toggle() {
    studioState.setOpen(!open);
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export function useStudioOpen(): boolean {
  return useSyncExternalStore(studioState.subscribe, studioState.isOpen, studioState.isOpen);
}
