// Almacén de tomas en IndexedDB (SPEC-04 §4). Lo usan el offscreen y la página de descarga,
// los dos de la extensión: el audio nunca pasa por el panel ni por YouTube (D-53).
import { withMixDefaults, type MixSettings } from "./mix-settings";
import { defaultTakeName, nextTakeNumber, retention, type StoredTake } from "./takes";

export const DB_NAME = "repertorio-vocal-estudio";
const DB_VERSION = 1;
const TAKES = "takes";
const AUDIO = "audio";
const BY_VIDEO = "byVideo";

export type AudioKind = "voz" | "pista";

/** El audio se guarda como bytes + tipo: funciona igual en Chrome y en los tests (Node). */
type StoredAudio = { type: string; data: ArrayBuffer };

function isStoredAudio(value: unknown): value is StoredAudio {
  return (
    typeof value === "object" &&
    value !== null &&
    "data" in value &&
    Object.prototype.toString.call(value.data) === "[object ArrayBuffer]" &&
    "type" in value &&
    typeof value.type === "string"
  );
}

/** Lo que se sabe de una toma al terminar de grabarla; el almacén pone id, número y nombre. */
export type NewTake = Omit<
  StoredTake,
  "id" | "number" | "name" | "keep" | "downloadedAt" | "bytes" | "voiceGain" | "trackGain"
>;

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Error de IndexedDB"));
  });
}

function finished(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Error de IndexedDB"));
    tx.onabort = () => reject(tx.error ?? new Error("Transacción cancelada"));
  });
}

function isStoredTake(value: unknown): value is StoredTake {
  return typeof value === "object" && value !== null && "id" in value && typeof value.id === "string";
}

/** Registro leído de la base: los de versiones anteriores no traen la mezcla (SPEC-05) ni el retraso medido (SPEC-05.1). */
function readTake(value: unknown): StoredTake | null {
  if (!isStoredTake(value)) return null;
  const measured: unknown = Reflect.get(value, "measuredLatencyMs");
  return withMixDefaults({ ...value, measuredLatencyMs: typeof measured === "number" && Number.isFinite(measured) ? measured : 0 });
}

function readTakes(values: readonly unknown[]): StoredTake[] {
  return values.flatMap((value) => {
    const take = readTake(value);
    return take ? [take] : [];
  });
}

export function openTakesDb(name: string = DB_NAME): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(TAKES)) {
        const takes = db.createObjectStore(TAKES, { keyPath: "id" });
        takes.createIndex(BY_VIDEO, "videoId");
        takes.createIndex("byCreatedAt", "createdAt");
      }
      if (!db.objectStoreNames.contains(AUDIO)) db.createObjectStore(AUDIO);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("No se pudo abrir la base de datos de tomas"));
  });
}

/** Tomas de un video. `null` no se indexa en IndexedDB: esas se buscan recorriendo todas. */
async function takesOfVideo(store: IDBObjectStore, videoId: string | null): Promise<StoredTake[]> {
  const all: unknown[] =
    videoId === null ? await request(store.getAll()) : await request(store.index(BY_VIDEO).getAll(videoId));
  return readTakes(all).filter((t) => t.videoId === videoId);
}

/** Guarda registro + voz + pista en una sola transacción (o todo o nada). */
export async function saveTake(db: IDBDatabase, input: NewTake, voice: Blob, track: Blob): Promise<StoredTake> {
  // Los bytes se leen antes de abrir la transacción: dentro solo puede haber operaciones de IndexedDB.
  const [voiceData, trackData] = await Promise.all([voice.arrayBuffer(), track.arrayBuffer()]);
  const tx = db.transaction([TAKES, AUDIO], "readwrite");
  const done = finished(tx);
  const takes = tx.objectStore(TAKES);
  const existing = await takesOfVideo(takes, input.videoId);
  const number = nextTakeNumber(existing.map((t) => t.number));
  const take: StoredTake = {
    ...input,
    id: crypto.randomUUID(),
    number,
    name: defaultTakeName(input.videoTitle, number, new Date(input.createdAt)),
    keep: false,
    downloadedAt: null,
    voiceGain: 1,
    trackGain: 1,
    bytes: voice.size + track.size,
  };
  takes.put(take);
  const audio = tx.objectStore(AUDIO);
  audio.put({ type: voice.type, data: voiceData } satisfies StoredAudio, [take.id, "voz"]);
  audio.put({ type: track.type, data: trackData } satisfies StoredAudio, [take.id, "pista"]);
  await done;
  return take;
}

export async function listTakes(db: IDBDatabase, videoId: string | null): Promise<StoredTake[]> {
  const tx = db.transaction(TAKES, "readonly");
  return takesOfVideo(tx.objectStore(TAKES), videoId);
}

export async function listAllTakes(db: IDBDatabase): Promise<StoredTake[]> {
  const all: unknown[] = await request(db.transaction(TAKES, "readonly").objectStore(TAKES).getAll());
  return readTakes(all);
}

export async function getTake(db: IDBDatabase, id: string): Promise<StoredTake | null> {
  const value: unknown = await request(db.transaction(TAKES, "readonly").objectStore(TAKES).get(id));
  return readTake(value);
}

export async function getAudio(db: IDBDatabase, id: string, kind: AudioKind): Promise<Blob | null> {
  const value: unknown = await request(db.transaction(AUDIO, "readonly").objectStore(AUDIO).get([id, kind]));
  return isStoredAudio(value) ? new Blob([value.data], { type: value.type }) : null;
}

async function updateTake(
  db: IDBDatabase,
  id: string,
  change: (take: StoredTake) => StoredTake,
): Promise<StoredTake | null> {
  const tx = db.transaction(TAKES, "readwrite");
  const done = finished(tx);
  const store = tx.objectStore(TAKES);
  const value = readTake(await request(store.get(id)));
  if (!value) {
    await done;
    return null;
  }
  const updated = change(value);
  store.put(updated);
  await done;
  return updated;
}

export function renameTake(db: IDBDatabase, id: string, name: string): Promise<StoredTake | null> {
  return updateTake(db, id, (take) => ({ ...take, name }));
}

export function setKeep(db: IDBDatabase, id: string, keep: boolean): Promise<StoredTake | null> {
  return updateTake(db, id, (take) => ({ ...take, keep }));
}

export function setMix(db: IDBDatabase, id: string, mix: MixSettings): Promise<StoredTake | null> {
  return updateTake(db, id, (take) => withMixDefaults({ ...take, ...mix }));
}

export function markDownloaded(db: IDBDatabase, id: string, at: number): Promise<StoredTake | null> {
  return updateTake(db, id, (take) => ({ ...take, downloadedAt: at }));
}

/** Borra registro + audios en una sola transacción. */
export async function deleteTakes(db: IDBDatabase, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  const tx = db.transaction([TAKES, AUDIO], "readwrite");
  const done = finished(tx);
  const takes = tx.objectStore(TAKES);
  const audio = tx.objectStore(AUDIO);
  for (const id of ids) {
    takes.delete(id);
    audio.delete([id, "voz"]);
    audio.delete([id, "pista"]);
  }
  await done;
}

export function deleteTake(db: IDBDatabase, id: string): Promise<void> {
  return deleteTakes(db, [id]);
}

/** Borra las tomas caducadas (G8) y devuelve cuántas eran. */
export async function purgeExpired(db: IDBDatabase, now: number): Promise<number> {
  const expired = (await listAllTakes(db)).filter((t) => retention(t, now).expired).map((t) => t.id);
  await deleteTakes(db, expired);
  return expired.length;
}

export type TakesUsage = { takesCount: number; bytes: number; expiringSoon: number };

/** Totales de todas las canciones: nº de tomas, bytes y cuántas caducan pronto. */
export async function takesUsage(db: IDBDatabase, now: number): Promise<TakesUsage> {
  const all = await listAllTakes(db);
  return {
    takesCount: all.length,
    bytes: all.reduce((sum, t) => sum + t.bytes, 0),
    expiringSoon: all.filter((t) => {
      const r = retention(t, now);
      return !r.expired && r.warn;
    }).length,
  };
}
