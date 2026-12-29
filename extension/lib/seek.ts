// Moverse por la reproducción de una toma (SPEC-05.1 N1–N4). Lógica pura.

/** Paso de los botones −5 s / +5 s y de las flechas. */
export const SEEK_STEP_MS = 5000;

/** Posición acotada a la toma, en ms enteros. */
export function clampPosition(positionMs: number, durationMs: number): number {
  if (!Number.isFinite(positionMs) || durationMs <= 0) return 0;
  return Math.round(Math.min(durationMs, Math.max(0, positionMs)));
}

/** Avanza o retrocede `deltaMs` sin salirse de la toma. */
export function seekBy(positionMs: number, deltaMs: number, durationMs: number): number {
  return clampPosition(positionMs + deltaMs, durationMs);
}

/** Posición desde la que reproducir: al final de la toma se vuelve a empezar. */
export function playFrom(positionMs: number, durationMs: number): number {
  const position = clampPosition(positionMs, durationMs);
  return position >= durationMs - 250 ? 0 : position;
}
