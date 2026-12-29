// Mezcla de una toma (SPEC-05): volumen de cada pista y sincronía de la voz.
// Lógica pura: se prueba sin navegador.

export type MixSettings = { voiceGain: number; trackGain: number; latencyMs: number };

export const GAIN_MIN = 0;
export const GAIN_MAX = 1.5;
export const GAIN_STEP = 0.05;
/** ±500 ms (SPEC-05.1 L1): cubre la latencia de interfaces por USB en Windows y deja margen para Bluetooth. */
export const LATENCY_MIN = -500;
export const LATENCY_MAX = 500;
export const LATENCY_STEP = 5;

export const DEFAULT_MIX: MixSettings = { voiceGain: 1, trackGain: 1, latencyMs: 0 };

function clampToStep(value: number, min: number, max: number, step: number): number {
  if (!Number.isFinite(value)) return min <= 0 && max >= 0 ? 0 : min;
  const stepped = Math.round(value / step) * step;
  // Redondeo a 2 decimales para que 0.05 * 21 no quede en 1.0500000000000003.
  return Math.round(Math.min(max, Math.max(min, stepped)) * 100) / 100;
}

export function clampGain(value: number): number {
  return Number.isFinite(value) ? clampToStep(value, GAIN_MIN, GAIN_MAX, GAIN_STEP) : 1;
}

export function clampLatency(value: number): number {
  return clampToStep(value, LATENCY_MIN, LATENCY_MAX, LATENCY_STEP);
}

/** Valores de mezcla de un registro guardado; los de versiones anteriores no los tienen. */
export function withMixDefaults<T extends object>(take: T): T & MixSettings {
  const read = (key: keyof MixSettings): number | undefined => {
    const value: unknown = Reflect.get(take, key);
    return typeof value === "number" && Number.isFinite(value) ? value : undefined;
  };
  return {
    ...take,
    voiceGain: clampGain(read("voiceGain") ?? DEFAULT_MIX.voiceGain),
    trackGain: clampGain(read("trackGain") ?? DEFAULT_MIX.trackGain),
    latencyMs: clampLatency(read("latencyMs") ?? DEFAULT_MIX.latencyMs),
  };
}

/**
 * Retraso medido del equipo (SPEC-05.1 L2), como sincronía en ms: el karaoke llega tarde a tus
 * oídos (salida del Estudio) y tu voz tarda en entrar (micrófono), así que la voz queda
 * corrida hacia atrás y hay que adelantarla. Valores en segundos, como los da el navegador.
 */
export function measuredLatencyMs(outputS: number, baseS: number, inputS: number): number {
  const parts = [outputS, baseS, inputS].map((value) => (Number.isFinite(value) && value > 0 ? value : 0));
  const total = parts.reduce((sum, value) => sum + value, 0);
  return clampLatency(-total * 1000) || 0; // Sin -0.
}

/** «120 %», o «Silencio» a 0. */
export function gainLabel(gain: number): string {
  return gain <= 0 ? "Silencio" : `${Math.round(gain * 100)} %`;
}

/** «+25 ms · más tarde», «−10 ms · antes», «0 ms». */
export function latencyLabel(ms: number): string {
  if (ms === 0) return "0 ms";
  return ms > 0 ? `+${ms} ms · más tarde` : `−${Math.abs(ms)} ms · antes`;
}

/**
 * Retardos finales de cada pista (en segundos) al reproducir o mezclar.
 * Sincronía positiva: la voz arranca más tarde. Negativa: en vez de adelantar la voz
 * (no se puede empezar antes de cero), se retrasa el karaoke lo mismo.
 */
export function delaysWithLatency(
  voiceDelay: number,
  trackDelay: number,
  latencyMs: number,
): { voice: number; track: number } {
  const shift = latencyMs / 1000;
  const voice = voiceDelay + Math.max(0, shift);
  const track = trackDelay + Math.max(0, -shift);
  // Que el que empieza antes empiece en 0: no hace falta silencio al principio.
  const lead = Math.min(voice, track);
  return { voice: voice - lead, track: track - lead };
}
