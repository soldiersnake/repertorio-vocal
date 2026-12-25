// Posición del panel cuando el usuario lo arrastra. Lógica pura: se prueba sin navegador.

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };

/** Margen mínimo entre el panel y el borde de la ventana. */
export const EDGE_MARGIN = 8;

/** Mantiene el panel dentro de la ventana (la esquina superior izquierda manda si no cabe). */
export function clampPosition(
  position: Point,
  panel: Size,
  viewport: Size,
  margin = EDGE_MARGIN,
): Point {
  const maxX = Math.max(margin, viewport.width - panel.width - margin);
  const maxY = Math.max(margin, viewport.height - panel.height - margin);
  return {
    x: Math.round(Math.min(Math.max(position.x, margin), maxX)),
    y: Math.round(Math.min(Math.max(position.y, margin), maxY)),
  };
}

/** Lee una posición guardada; cualquier otra cosa cuenta como «sin posición» (esquina por defecto). */
export function parsePosition(value: unknown): Point | null {
  if (
    typeof value !== "object" ||
    value === null ||
    !("x" in value) ||
    !("y" in value)
  )
    return null;
  const { x, y } = value;
  return typeof x === "number" &&
    Number.isFinite(x) &&
    typeof y === "number" &&
    Number.isFinite(y)
    ? { x, y }
    : null;
}
