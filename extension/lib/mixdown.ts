// Mezcla voz + karaoke para descargar (SPEC-04 §5.5). Lógica pura sobre muestras, por tramos:
// así una toma larga no necesita tener la mezcla entera en memoria.

/** Pistas ya decodificadas a la misma frecuencia de muestreo. */
export type MixInput = {
  /** Canales de la voz (1 o 2). */
  voice: readonly Float32Array[];
  /** Canales del karaoke (1 o 2). */
  track: readonly Float32Array[];
  /** Retardo de cada pista en muestras (como en el reproductor). */
  voiceDelay: number;
  trackDelay: number;
  /** Volumen de cada pista (SPEC-05); 1 = 100 %. */
  voiceGain?: number;
  trackGain?: number;
};

/** Margen bajo 0 dB al normalizar: ~−0,2 dBFS, para que el codificador no recorte. */
const PEAK_TARGET = 0.98;
const PEAK_CHUNK = 48_000 * 10;

/** Longitud total de la mezcla, en muestras. */
export function mixLength({ voice, track, voiceDelay, trackDelay }: MixInput): number {
  const voiceLength = voice[0]?.length ?? 0;
  const trackLength = track[0]?.length ?? 0;
  return Math.max(voiceLength + voiceDelay, trackLength + trackDelay);
}

/** Retardo de una pista en muestras, a partir de los milisegundos guardados en la toma. */
export function delayInSamples(delayMs: number, sampleRate: number): number {
  return Math.max(0, Math.round((delayMs / 1000) * sampleRate));
}

function addInto(
  out: Float32Array,
  channels: readonly Float32Array[],
  channel: number,
  delay: number,
  start: number,
  gain: number,
) {
  // Mono: el mismo canal en izquierda y derecha.
  const source = channels[Math.min(channel, channels.length - 1)];
  if (!source || gain === 0) return;
  for (let i = 0; i < out.length; i++) {
    const j = start + i - delay;
    if (j >= 0 && j < source.length) out[i] = (out[i] ?? 0) + (source[j] ?? 0) * gain;
  }
}

/**
 * Un tramo estéreo de la mezcla: `[start, start + length)` en muestras, con el volumen de cada
 * pista y un factor global (`scale`, de la normalización), recortado a [-1, 1] por seguridad.
 */
export function mixRange(
  input: MixInput,
  start: number,
  length: number,
  scale = 1,
): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const out: [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] = [
    new Float32Array(length),
    new Float32Array(length),
  ];
  out.forEach((channel, c) => {
    addInto(channel, input.voice, c, input.voiceDelay, start, (input.voiceGain ?? 1) * scale);
    addInto(channel, input.track, c, input.trackDelay, start, (input.trackGain ?? 1) * scale);
    for (let i = 0; i < channel.length; i++) {
      const v = channel[i] ?? 0;
      channel[i] = v > 1 ? 1 : v < -1 ? -1 : v;
    }
  });
  return out;
}

/** Pico absoluto de la mezcla (sin recortar), recorriéndola por tramos. */
export function peakOf(input: MixInput): number {
  const total = mixLength(input);
  let peak = 0;
  for (let start = 0; start < total; start += PEAK_CHUNK) {
    const length = Math.min(PEAK_CHUNK, total - start);
    const left = new Float32Array(length);
    const right = new Float32Array(length);
    [left, right].forEach((channel, c) => {
      addInto(channel, input.voice, c, input.voiceDelay, start, input.voiceGain ?? 1);
      addInto(channel, input.track, c, input.trackDelay, start, input.trackGain ?? 1);
      for (const v of channel) peak = Math.max(peak, Math.abs(v));
    });
  }
  return peak;
}

/** Factor para que la mezcla no sature (SPEC-05 M7): 1 si ya cabe; si no, lo justo. */
export function normalizeFactor(peak: number): number {
  return peak > 1 ? PEAK_TARGET / peak : 1;
}
