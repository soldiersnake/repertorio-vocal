import { describe, expect, it } from "vitest";
import {
  cleanVideoTitle,
  defaultTakeName,
  fileNameFor,
  formatBytes,
  formatTakeNumber,
  isLowSpace,
  nextTakeNumber,
  retention,
  retentionLabel,
  sortTakes,
  validateTakeName,
} from "./takes";

const DAY = 24 * 60 * 60 * 1000;

describe("cleanVideoTitle", () => {
  it("quita el contador de notificaciones y « - YouTube»", () => {
    expect(cleanVideoTitle("(3) Dante Spinetta - Soltar (Karaoke) - YouTube")).toBe(
      "Dante Spinetta - Soltar (Karaoke)",
    );
    expect(cleanVideoTitle("(99+) Wicked Game - YouTube")).toBe("Wicked Game");
  });

  it("deja igual un título limpio y usa «Toma» si no hay título", () => {
    expect(cleanVideoTitle("Soltar (Karaoke)")).toBe("Soltar (Karaoke)");
    expect(cleanVideoTitle("  ")).toBe("Toma");
    expect(cleanVideoTitle("YouTube")).toBe("YouTube");
  });
});

describe("numeración y nombre por defecto", () => {
  it("siguiente número: el mayor + 1, la primera es 1", () => {
    expect(nextTakeNumber([])).toBe(1);
    expect(nextTakeNumber([1, 2, 5])).toBe(6);
  });

  it("dos cifras hasta 99, tres desde 100", () => {
    expect(formatTakeNumber(1)).toBe("01");
    expect(formatTakeNumber(99)).toBe("99");
    expect(formatTakeNumber(100)).toBe("100");
  });

  it("título - NN (dd-mm-aa)", () => {
    const date = new Date(2026, 11, 25, 12, 40);
    expect(defaultTakeName("Dante Spinetta - Soltar (Karaoke) - YouTube", 1, date)).toBe(
      "Dante Spinetta - Soltar (Karaoke) - 01 (25-12-26)",
    );
    expect(defaultTakeName("", 12, new Date(2027, 0, 3))).toBe("Toma - 12 (03-01-27)");
  });
});

describe("validateTakeName", () => {
  it("recorta y acepta nombres normales", () => {
    expect(validateTakeName("  La   buena ")).toEqual({ ok: true, name: "La buena" });
  });

  it("rechaza vacíos y demasiado largos", () => {
    expect(validateTakeName("   ").ok).toBe(false);
    expect(validateTakeName("x".repeat(151)).ok).toBe(false);
    expect(validateTakeName("x".repeat(150)).ok).toBe(true);
  });
});

describe("fileNameFor", () => {
  it("añade el sufijo de cada formato", () => {
    const name = "Soltar (Karaoke) - 01 (25-12-26)";
    expect(fileNameFor(name, "mezcla")).toBe("Soltar (Karaoke) - 01 (25-12-26).webm");
    expect(fileNameFor(name, "voz")).toBe("Soltar (Karaoke) - 01 (25-12-26) - voz.webm");
    expect(fileNameFor(name, "pistas")).toBe("Soltar (Karaoke) - 01 (25-12-26) - pistas.zip");
    expect(fileNameFor(name, "mezcla-mp3")).toBe("Soltar (Karaoke) - 01 (25-12-26).mp3");
  });

  it("quita caracteres no válidos en Windows y puntos finales", () => {
    expect(fileNameFor('AC/DC: "Back" <in> Black? *|\\ ...', "voz")).toBe("ACDC Back in Black - voz.webm");
    expect(fileNameFor("???", "mezcla")).toBe("Toma.webm");
    expect(fileNameFor("CON", "mezcla")).toBe("_CON.webm");
  });

  it("limita la longitud", () => {
    expect(fileNameFor("a".repeat(300), "mezcla").length).toBe(180 + ".webm".length);
  });
});

describe("sortTakes", () => {
  it("la más nueva primero", () => {
    expect(sortTakes([{ createdAt: 1 }, { createdAt: 3 }, { createdAt: 2 }]).map((t) => t.createdAt)).toEqual([
      3, 2, 1,
    ]);
  });
});

describe("retention", () => {
  const created = new Date(2026, 11, 1, 10, 0).getTime();

  it("con ★ nunca caduca", () => {
    expect(retention({ createdAt: created, keep: true }, created + 400 * DAY)).toEqual({
      expired: false,
      daysLeft: null,
      warn: false,
    });
  });

  it("recién grabada: 30 días, sin aviso", () => {
    expect(retention({ createdAt: created, keep: false }, created)).toEqual({
      expired: false,
      daysLeft: 30,
      warn: false,
    });
  });

  it("avisa cuando faltan 5 días o menos", () => {
    expect(retention({ createdAt: created, keep: false }, created + 24 * DAY).daysLeft).toBe(6);
    expect(retention({ createdAt: created, keep: false }, created + 24 * DAY).warn).toBe(false);
    expect(retention({ createdAt: created, keep: false }, created + 25 * DAY)).toMatchObject({ daysLeft: 5, warn: true });
  });

  it("el día que vence es «hoy» y pasado el plazo está caducada", () => {
    const sameDayEarlier = created + 30 * DAY - 2 * 60 * 60 * 1000;
    expect(retention({ createdAt: created, keep: false }, sameDayEarlier)).toMatchObject({ expired: false, daysLeft: 0 });
    expect(retention({ createdAt: created, keep: false }, created + 30 * DAY).expired).toBe(true);
    expect(retention({ createdAt: created, keep: false }, created + 31 * DAY).expired).toBe(true);
  });

  it("cuenta bien a través de un cambio de año", () => {
    const dec20 = new Date(2026, 11, 20, 23, 0).getTime();
    expect(retention({ createdAt: dec20, keep: false }, new Date(2027, 0, 18, 1, 0).getTime()).daysLeft).toBe(1);
  });
});

describe("retentionLabel", () => {
  it("hoy, mañana o en N días", () => {
    expect(retentionLabel(0)).toBe("Se borra hoy");
    expect(retentionLabel(1)).toBe("Se borra mañana");
    expect(retentionLabel(4)).toBe("Se borra en 4 días");
  });
});

describe("espacio", () => {
  it("formatBytes en KB, MB y GB", () => {
    expect(formatBytes(500)).toBe("1 KB");
    expect(formatBytes(850 * 1024)).toBe("850 KB");
    expect(formatBytes(148 * 1024 ** 2)).toBe("148 MB");
    expect(formatBytes(1.4 * 1024 ** 3)).toBe("1,4 GB");
  });

  it("poco espacio por debajo de 1 GB libre", () => {
    expect(isLowSpace(900 * 1024 ** 2)).toBe(true);
    expect(isLowSpace(5 * 1024 ** 3)).toBe(false);
  });
});
