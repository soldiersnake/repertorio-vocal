// Tomas guardadas (SPEC-04): nombres, numeración, caducidad, nombres de archivo y espacio.
// Lógica pura: se prueba sin navegador.

/** Una toma tal como se guarda en IndexedDB (solo metadatos; el audio va aparte). */
export type StoredTake = {
  id: string;
  videoId: string | null;
  videoTitle: string;
  name: string;
  /** Nº de toma de ese video (1, 2, 3…), base del «NN» del nombre. */
  number: number;
  createdAt: number;
  /** ★ Conservar: no caduca. */
  keep: boolean;
  downloadedAt: number | null;
  durationMs: number;
  startSecond: number;
  voiceDelayMs: number;
  trackDelayMs: number;
  /** Sincronía de la voz en ms (SPEC-05): positiva = más tarde. */
  latencyMs: number;
  /** Retraso del equipo medido al grabar (SPEC-05.1 L2); 0 en tomas anteriores a la 0.4.1. */
  measuredLatencyMs: number;
  /** Volumen de cada pista (SPEC-05); 1 = 100 %. */
  voiceGain: number;
  trackGain: number;
  voiceMime: string;
  trackMime: string;
  bytes: number;
};

/** Lo que necesita el panel para la lista (nunca audio). */
export type TakeSummary = Pick<
  StoredTake,
  "id" | "name" | "number" | "createdAt" | "keep" | "downloadedAt" | "durationMs" | "bytes"
>;

export type DownloadFormat = "mezcla" | "mezcla-mp3" | "voz" | "pistas";

export const DOWNLOAD_FORMATS: readonly DownloadFormat[] = ["mezcla", "mezcla-mp3", "voz", "pistas"];

export function isDownloadFormat(value: unknown): value is DownloadFormat {
  return DOWNLOAD_FORMATS.some((format) => format === value);
}

export const TAKE_RETENTION_DAYS = 30;
export const WARN_DAYS = 5;
export const MAX_NAME_LENGTH = 150;
export const LOW_SPACE_BYTES = 1024 ** 3;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_FILE_NAME = 180;
const FALLBACK_TITLE = "Toma";

export function toSummary(take: StoredTake): TakeSummary {
  const { id, name, number, createdAt, keep, downloadedAt, durationMs, bytes } = take;
  return { id, name, number, createdAt, keep, downloadedAt, durationMs, bytes };
}

/** «(3) Dante Spinetta - Soltar (Karaoke) - YouTube» → «Dante Spinetta - Soltar (Karaoke)». */
export function cleanVideoTitle(title: string): string {
  const clean = title
    .replace(/^\(\d+\+?\)\s*/, "")
    .replace(/\s*-\s*YouTube\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return clean || FALLBACK_TITLE;
}

/** El mayor número usado + 1; la primera toma es la 1. */
export function nextTakeNumber(numbers: readonly number[]): number {
  return numbers.reduce((max, n) => Math.max(max, n), 0) + 1;
}

/** 1 → «01», 100 → «100». */
export function formatTakeNumber(n: number): string {
  return String(n).padStart(2, "0");
}

/** Fecha local en dd-mm-aa. */
export function formatTakeDate(date: Date): string {
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const yy = String(date.getFullYear() % 100).padStart(2, "0");
  return `${dd}-${mm}-${yy}`;
}

/** «Dante Spinetta - Soltar (Karaoke) - 01 (25-12-26)». */
export function defaultTakeName(title: string, n: number, date: Date): string {
  return `${cleanVideoTitle(title)} - ${formatTakeNumber(n)} (${formatTakeDate(date)})`;
}

export type NameCheck = { ok: true; name: string } | { ok: false; message: string };

export function validateTakeName(input: string): NameCheck {
  const name = input.replace(/\s+/g, " ").trim();
  if (!name) return { ok: false, message: "Escribe un nombre para la toma." };
  if (name.length > MAX_NAME_LENGTH) {
    return { ok: false, message: `El nombre puede tener hasta ${MAX_NAME_LENGTH} caracteres.` };
  }
  return { ok: true, name };
}

const SUFFIX: Record<DownloadFormat, string> = {
  mezcla: ".webm",
  "mezcla-mp3": ".mp3",
  voz: " - voz.webm",
  pistas: " - pistas.zip",
};

/** Nombre de archivo válido en Windows a partir del nombre de la toma. */
export function fileNameFor(name: string, format: DownloadFormat): string {
  let base = name
    .replace(/[\\/:*?"<>|]/g, "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  base = base.slice(0, MAX_FILE_NAME).replace(/[.\s]+$/, "");
  if (!base) base = FALLBACK_TITLE;
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(base)) base = `_${base}`;
  return `${base}${SUFFIX[format]}`;
}

/** La más nueva primero. */
export function sortTakes<T extends Pick<StoredTake, "createdAt">>(takes: readonly T[]): T[] {
  return [...takes].sort((a, b) => b.createdAt - a.createdAt);
}

export type Retention = { expired: boolean; daysLeft: number | null; warn: boolean };

function startOfDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * Caducidad de una toma (G8): 30 días desde que se grabó, salvo ★.
 * `daysLeft` cuenta días de calendario: 0 = se borra hoy, 1 = mañana.
 */
export function retention(take: Pick<StoredTake, "createdAt" | "keep">, now: number): Retention {
  if (take.keep) return { expired: false, daysLeft: null, warn: false };
  const expiresAt = take.createdAt + TAKE_RETENTION_DAYS * DAY_MS;
  if (expiresAt <= now) return { expired: true, daysLeft: 0, warn: true };
  const daysLeft = Math.round((startOfDay(expiresAt) - startOfDay(now)) / DAY_MS);
  return { expired: false, daysLeft, warn: daysLeft <= WARN_DAYS };
}

export function retentionLabel(daysLeft: number): string {
  if (daysLeft <= 0) return "Se borra hoy";
  if (daysLeft === 1) return "Se borra mañana";
  return `Se borra en ${daysLeft} días`;
}

/** «850 KB», «148 MB», «1,4 GB». */
export function formatBytes(bytes: number): string {
  if (bytes < 1024 ** 2) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 ** 3) return `${Math.round(bytes / 1024 ** 2)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1).replace(".", ",")} GB`;
}

export function isLowSpace(freeBytes: number): boolean {
  return freeBytes < LOW_SPACE_BYTES;
}
