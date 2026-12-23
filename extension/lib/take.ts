/** Duración en `m:ss` (o `h:mm:ss` si pasa de una hora), redondeando hacia abajo. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const ss = String(seconds).padStart(2, "0");
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, "0")}:${ss}`;
  return `${minutes}:${ss}`;
}

/**
 * Retrasos de arranque para reproducir las dos pistas alineadas.
 * Cada grabador empezó en un instante (ms); la que empezó después arranca más tarde.
 */
export function alignmentDelays(voiceStartMs: number, trackStartMs: number): { voice: number; track: number } {
  const base = Math.min(voiceStartMs, trackStartMs);
  return { voice: (voiceStartMs - base) / 1000, track: (trackStartMs - base) / 1000 };
}

export type TakePhase =
  | { name: "idle" }
  | { name: "counting"; secondsLeft: number }
  /** `elapsedMs`: lo grabado antes de la última reanudación; `startedAt`: cuándo se reanudó. */
  | { name: "recording"; startedAt: number; elapsedMs: number }
  | { name: "paused"; elapsedMs: number }
  | { name: "processing" };

export type TakeEvent =
  | { type: "arm"; seconds: number }
  | { type: "tick" }
  | { type: "cancel" }
  | { type: "start"; now: number }
  | { type: "pause"; now: number }
  | { type: "resume"; now: number }
  | { type: "stop" }
  | { type: "recorded" }
  | { type: "failed" };

/** Tiempo grabado de la toma, sin contar las pausas. */
export function takeElapsedMs(state: TakePhase, now: number): number {
  if (state.name === "recording") return state.elapsedMs + Math.max(0, now - state.startedAt);
  if (state.name === "paused") return state.elapsedMs;
  return 0;
}

/** Estados de una toma: espera → cuenta atrás → grabando ⇄ en pausa → procesando → espera. */
export function takeReducer(state: TakePhase, event: TakeEvent): TakePhase {
  switch (state.name) {
    case "idle":
      return event.type === "arm" ? { name: "counting", secondsLeft: event.seconds } : state;
    case "counting":
      if (event.type === "cancel") return { name: "idle" };
      if (event.type === "tick") {
        return state.secondsLeft > 1 ? { name: "counting", secondsLeft: state.secondsLeft - 1 } : state;
      }
      if (event.type === "start") return { name: "recording", startedAt: event.now, elapsedMs: 0 };
      return state;
    case "recording":
      if (event.type === "pause") return { name: "paused", elapsedMs: takeElapsedMs(state, event.now) };
      if (event.type === "stop") return { name: "processing" };
      if (event.type === "failed") return { name: "idle" };
      return state;
    case "paused":
      if (event.type === "resume") return { name: "recording", startedAt: event.now, elapsedMs: state.elapsedMs };
      if (event.type === "stop") return { name: "processing" };
      if (event.type === "failed") return { name: "idle" };
      return state;
    case "processing":
      return event.type === "recorded" || event.type === "failed" ? { name: "idle" } : state;
  }
}
