// @vitest-environment node
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  deleteTake,
  getAudio,
  getTake,
  listTakes,
  markDownloaded,
  openTakesDb,
  purgeExpired,
  renameTake,
  saveTake,
  setKeep,
  setMix,
  takesUsage,
  type NewTake,
} from "./takes-db";

const DAY = 24 * 60 * 60 * 1000;
const CREATED = new Date(2026, 11, 25, 12, 40).getTime();

function newTake(overrides: Partial<NewTake> = {}): NewTake {
  return {
    videoId: "abcdefghijk",
    videoTitle: "(2) Dante Spinetta - Soltar (Karaoke) - YouTube",
    createdAt: CREATED,
    durationMs: 61_000,
    startSecond: 0,
    voiceDelayMs: 0,
    trackDelayMs: 12,
    latencyMs: 0,
    measuredLatencyMs: -45,
    voiceMime: "audio/webm;codecs=opus",
    trackMime: "audio/webm;codecs=opus",
    ...overrides,
  };
}

const voice = () => new Blob([new Uint8Array(1000)], { type: "audio/webm" });
const track = () => new Blob([new Uint8Array(3000)], { type: "audio/webm" });

let db: IDBDatabase;
let dbCount = 0;

beforeEach(async () => {
  dbCount += 1;
  db = await openTakesDb(`prueba-${dbCount}`);
});

afterEach(() => db.close());

describe("saveTake", () => {
  it("guarda metadatos y los dos audios con nombre y número", async () => {
    const take = await saveTake(db, newTake(), voice(), track());
    expect(take).toMatchObject({
      name: "Dante Spinetta - Soltar (Karaoke) - 01 (25-12-26)",
      number: 1,
      keep: false,
      downloadedAt: null,
      bytes: 4000,
    });
    expect(await getTake(db, take.id)).toEqual(take);
    expect((await getAudio(db, take.id, "voz"))?.size).toBe(1000);
    expect((await getAudio(db, take.id, "pista"))?.size).toBe(3000);
  });

  it("numera por video: 01, 02… y cada video empieza en 01", async () => {
    await saveTake(db, newTake(), voice(), track());
    const second = await saveTake(db, newTake(), voice(), track());
    const other = await saveTake(db, newTake({ videoId: "zzzzzzzzzzz", videoTitle: "Otra" }), voice(), track());
    expect(second.name).toContain(" - 02 (");
    expect(other.name).toBe("Otra - 01 (25-12-26)");
  });

  it("tras borrar la última reutiliza su número; tras borrar una del medio, no renumera", async () => {
    const t1 = await saveTake(db, newTake(), voice(), track());
    await saveTake(db, newTake(), voice(), track());
    const t3 = await saveTake(db, newTake(), voice(), track());
    await deleteTake(db, t3.id);
    expect((await saveTake(db, newTake(), voice(), track())).number).toBe(3);
    await deleteTake(db, t1.id);
    expect((await saveTake(db, newTake(), voice(), track())).number).toBe(4);
  });

  it("las tomas sin video se agrupan aparte", async () => {
    await saveTake(db, newTake({ videoId: null, videoTitle: "" }), voice(), track());
    await saveTake(db, newTake(), voice(), track());
    const loose = await listTakes(db, null);
    expect(loose).toHaveLength(1);
    expect(loose[0]?.name).toBe("Toma - 01 (25-12-26)");
  });
});

describe("listar, renombrar, conservar y marcar descargada", () => {
  it("lista solo las del video pedido", async () => {
    await saveTake(db, newTake(), voice(), track());
    await saveTake(db, newTake({ videoId: "zzzzzzzzzzz" }), voice(), track());
    expect(await listTakes(db, "abcdefghijk")).toHaveLength(1);
  });

  it("los cambios persisten", async () => {
    const take = await saveTake(db, newTake(), voice(), track());
    await renameTake(db, take.id, "La buena");
    await setKeep(db, take.id, true);
    await markDownloaded(db, take.id, CREATED + 1000);
    expect(await getTake(db, take.id)).toMatchObject({ name: "La buena", keep: true, downloadedAt: CREATED + 1000 });
  });

  it("cambiar una toma que no existe devuelve null", async () => {
    expect(await renameTake(db, "no-existe", "x")).toBeNull();
  });
});

describe("borrar y caducidad", () => {
  it("borrar no deja audios huérfanos", async () => {
    const take = await saveTake(db, newTake(), voice(), track());
    await deleteTake(db, take.id);
    expect(await getTake(db, take.id)).toBeNull();
    expect(await getAudio(db, take.id, "voz")).toBeNull();
    expect(await getAudio(db, take.id, "pista")).toBeNull();
  });

  it("purgeExpired borra las de más de 30 días sin ★ y respeta las conservadas", async () => {
    const old = await saveTake(db, newTake(), voice(), track());
    const kept = await saveTake(db, newTake(), voice(), track());
    await setKeep(db, kept.id, true);
    const recent = await saveTake(db, newTake({ createdAt: CREATED + 20 * DAY }), voice(), track());
    expect(await purgeExpired(db, CREATED + 31 * DAY)).toBe(1);
    expect(await getTake(db, old.id)).toBeNull();
    expect(await getAudio(db, old.id, "voz")).toBeNull();
    expect(await getTake(db, kept.id)).not.toBeNull();
    expect(await getTake(db, recent.id)).not.toBeNull();
  });

  it("takesUsage cuenta tomas, bytes y las que caducan pronto", async () => {
    await saveTake(db, newTake(), voice(), track());
    await saveTake(db, newTake({ createdAt: CREATED + 10 * DAY }), voice(), track());
    expect(await takesUsage(db, CREATED + 26 * DAY)).toEqual({ takesCount: 2, bytes: 8000, expiringSoon: 1 });
  });
});

describe("mezcla (SPEC-05)", () => {
  it("una toma nueva empieza al 100 % con la sincronía con que se grabó", async () => {
    const take = await saveTake(db, newTake({ latencyMs: 25 }), voice(), track());
    expect(take).toMatchObject({ voiceGain: 1, trackGain: 1, latencyMs: 25 });
  });

  it("guarda volumen y sincronía", async () => {
    const take = await saveTake(db, newTake(), voice(), track());
    await setMix(db, take.id, { voiceGain: 1.2, trackGain: 0.5, latencyMs: -15 });
    expect(await getTake(db, take.id)).toMatchObject({ voiceGain: 1.2, trackGain: 0.5, latencyMs: -15 });
  });

  it("lee las tomas de versiones anteriores con los valores por defecto", async () => {
    const take = await saveTake(db, newTake(), voice(), track());
    // Simula un registro de la 0.3.0: sin volúmenes.
    const tx = db.transaction("takes", "readwrite");
    const old: Record<string, unknown> = { ...take };
    delete old.voiceGain;
    delete old.trackGain;
    delete old.measuredLatencyMs;
    tx.objectStore("takes").put(old);
    await new Promise((resolve) => (tx.oncomplete = resolve));
    expect(await getTake(db, take.id)).toMatchObject({ voiceGain: 1, trackGain: 1, latencyMs: 0, measuredLatencyMs: 0 });
  });

  it("guarda el retraso medido de la toma", async () => {
    const take = await saveTake(db, newTake(), voice(), track());
    expect((await getTake(db, take.id))?.measuredLatencyMs).toBe(-45);
  });
});
