import { describe, expect, it } from "vitest";
import { clampPosition, playFrom, seekBy, SEEK_STEP_MS } from "./seek";

describe("moverse por la toma", () => {
  it("acota la posición a la toma", () => {
    expect(clampPosition(-200, 10_000)).toBe(0);
    expect(clampPosition(12_000, 10_000)).toBe(10_000);
    expect(clampPosition(Number.NaN, 10_000)).toBe(0);
    expect(clampPosition(500, 0)).toBe(0);
  });
  it("±5 s sin salirse", () => {
    expect(seekBy(3000, -SEEK_STEP_MS, 10_000)).toBe(0);
    expect(seekBy(3000, SEEK_STEP_MS, 10_000)).toBe(8000);
    expect(seekBy(8000, SEEK_STEP_MS, 10_000)).toBe(10_000);
  });
  it("al final vuelve a empezar", () => {
    expect(playFrom(10_000, 10_000)).toBe(0);
    expect(playFrom(9_900, 10_000)).toBe(0);
    expect(playFrom(4_000, 10_000)).toBe(4_000);
  });
});
