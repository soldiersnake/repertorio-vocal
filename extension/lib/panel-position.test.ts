import { describe, expect, it } from "vitest";
import { clampPosition, parsePosition } from "./panel-position";

const viewport = { width: 1900, height: 1000 };
const panel = { width: 320, height: 300 };

describe("clampPosition", () => {
  it("deja igual una posición que cabe", () => {
    expect(clampPosition({ x: 500, y: 200 }, panel, viewport)).toEqual({
      x: 500,
      y: 200,
    });
  });

  it("no deja salir el panel por ningún borde", () => {
    expect(clampPosition({ x: -50, y: -20 }, panel, viewport)).toEqual({
      x: 8,
      y: 8,
    });
    expect(clampPosition({ x: 5000, y: 5000 }, panel, viewport)).toEqual({
      x: 1572,
      y: 692,
    });
  });

  it("si el panel no cabe, manda la esquina superior izquierda", () => {
    expect(
      clampPosition(
        { x: 300, y: 300 },
        { width: 900, height: 900 },
        { width: 600, height: 500 },
      ),
    ).toEqual({
      x: 8,
      y: 8,
    });
  });
});

describe("parsePosition", () => {
  it("lee posiciones válidas y descarta el resto", () => {
    expect(parsePosition({ x: 10, y: 20 })).toEqual({ x: 10, y: 20 });
    expect(parsePosition(null)).toBeNull();
    expect(parsePosition({ x: "10", y: 20 })).toBeNull();
    expect(parsePosition({ x: Number.NaN, y: 1 })).toBeNull();
  });
});
