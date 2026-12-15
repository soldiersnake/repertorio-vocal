/** Nivel por debajo del cual consideramos que no llega señal. */
export const SILENCE_DBFS = -60;
/** Pico a partir del cual avisamos de saturación. */
export const CLIP_DBFS = -1;
/** Tiempo sin señal antes de avisar. */
export const SILENCE_HINT_MS = 3000;

/** Valor eficaz (RMS) de un bloque de muestras en el rango −1..1. */
export function rms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return Math.sqrt(sum / samples.length);
}

/** Pico absoluto de un bloque de muestras. */
export function peak(samples: Float32Array): number {
  let max = 0;
  for (const sample of samples) {
    const abs = Math.abs(sample);
    if (abs > max) max = abs;
  }
  return max;
}

/** Amplitud lineal (0..1) a dBFS. El silencio absoluto es `-Infinity`; nunca pasa de 0. */
export function toDbfs(amplitude: number): number {
  if (amplitude <= 0) return -Infinity;
  return Math.min(0, 20 * Math.log10(amplitude));
}

/** Posición del vúmetro (0..1), lineal en dB entre −60 dBFS y 0 dBFS. */
export function meterLevel(dbfs: number): number {
  if (!Number.isFinite(dbfs) || dbfs <= SILENCE_DBFS) return 0;
  return Math.min(1, (dbfs - SILENCE_DBFS) / -SILENCE_DBFS);
}

export type LevelHint = "sin-senal" | "saturando" | null;

export type LevelTracker = {
  /** Momento (ms) desde el que no llega señal; `null` si ahora sí llega. */
  silentSince: number | null;
};

/**
 * Decide qué aviso mostrar bajo el vúmetro. Devuelve el aviso y el estado
 * actualizado para la siguiente lectura.
 */
export function levelHint(
  tracker: LevelTracker,
  reading: { rmsDbfs: number; peakDbfs: number },
  now: number,
): { hint: LevelHint; tracker: LevelTracker } {
  if (reading.peakDbfs >= CLIP_DBFS) {
    return { hint: "saturando", tracker: { silentSince: null } };
  }
  if (reading.rmsDbfs > SILENCE_DBFS) {
    return { hint: null, tracker: { silentSince: null } };
  }
  const silentSince = tracker.silentSince ?? now;
  const hint = now - silentSince >= SILENCE_HINT_MS ? "sin-senal" : null;
  return { hint, tracker: { silentSince } };
}

/** Marca de pico que cae despacio: sube al instante, baja `fallDb` por lectura. */
export function decayPeak(previousDbfs: number, currentDbfs: number, fallDb = 1.5): number {
  if (currentDbfs >= previousDbfs) return currentDbfs;
  const fallen = previousDbfs - fallDb;
  return Math.max(currentDbfs, fallen);
}
