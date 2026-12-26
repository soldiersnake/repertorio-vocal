// Página de descarga de tomas (SPEC-04 §5.5, G9). La abre el background en segundo plano:
// lee la toma de IndexedDB, prepara el archivo, lo descarga y se cierra sola.
// El audio no pasa por el panel ni por YouTube (D-53).
import { zipSync } from "fflate";
import {
  AudioBufferSource,
  BufferTarget,
  Mp3OutputFormat,
  Output,
  Quality,
  WebMOutputFormat,
  type OutputFormat,
} from "mediabunny";
import type { BackgroundMessage } from "@/lib/messages";
import { delaysWithLatency } from "@/lib/mix-settings";
import { mixLength, mixRange, normalizeFactor, peakOf, type MixInput } from "@/lib/mixdown";
import { fileNameFor, isDownloadFormat, type DownloadFormat, type StoredTake } from "@/lib/takes";
import { getAudio, getTake, markDownloaded, openTakesDb } from "@/lib/takes-db";

const SAMPLE_RATE = 48_000;
/** Tramos de 10 s: la mezcla de una toma larga no se tiene entera en memoria. */
const CHUNK_SECONDS = 10;
const OPUS_BITRATE = 128_000;
const MP3_BITRATE = 192_000;
const CLOSE_DELAY_MS = 1500;

const status = document.getElementById("status");
const retry = document.getElementById("retry");

function show(text: string): void {
  if (status) status.textContent = text;
}

const FORMAT_LABEL: Record<DownloadFormat, string> = {
  mezcla: "la mezcla (voz + karaoke)",
  "mezcla-mp3": "la mezcla en MP3",
  voz: "solo tu voz",
  pistas: "las pistas separadas",
};

async function decode(blob: Blob): Promise<AudioBuffer> {
  const context = new OfflineAudioContext(2, 1, SAMPLE_RATE);
  return context.decodeAudioData(await blob.arrayBuffer());
}

function channels(buffer: AudioBuffer): Float32Array[] {
  return Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
}

/** El codificador MP3 (LAME en WebAssembly) solo se carga si se pide MP3 (SPEC-05 M6). */
async function mp3Format(): Promise<OutputFormat> {
  const { registerMp3Encoder } = await import("@mediabunny/mp3-encoder");
  registerMp3Encoder();
  return new Mp3OutputFormat();
}

/**
 * Voz + karaoke como en el reproductor: con el volumen de cada pista y la sincronía de la toma,
 * normalizada para que no sature (SPEC-05 M7), en Opus (.webm) o MP3.
 */
async function renderMix(take: StoredTake, voiceBlob: Blob, trackBlob: Blob, mp3: boolean): Promise<Blob> {
  const [voice, track] = await Promise.all([decode(voiceBlob), decode(trackBlob)]);
  const delays = delaysWithLatency(take.voiceDelayMs / 1000, take.trackDelayMs / 1000, take.latencyMs);
  const input: MixInput = {
    voice: channels(voice),
    track: channels(track),
    voiceDelay: Math.round(delays.voice * SAMPLE_RATE),
    trackDelay: Math.round(delays.track * SAMPLE_RATE),
    voiceGain: take.voiceGain,
    trackGain: take.trackGain,
  };
  const total = mixLength(input);
  // Primera pasada: el pico de la mezcla; la segunda codifica ya con el volumen corregido.
  const scale = normalizeFactor(peakOf(input));
  const output = new Output({
    format: mp3 ? await mp3Format() : new WebMOutputFormat(),
    target: new BufferTarget(),
  });
  const source = new AudioBufferSource({
    codec: mp3 ? "mp3" : "opus",
    quality: new Quality({ bitrate: mp3 ? MP3_BITRATE : OPUS_BITRATE }),
  });
  output.addAudioTrack(source);
  await output.start();
  const chunk = CHUNK_SECONDS * SAMPLE_RATE;
  for (let start = 0; start < total; start += chunk) {
    const length = Math.min(chunk, total - start);
    const [left, right] = mixRange(input, start, length, scale);
    const buffer = new AudioBuffer({ length, sampleRate: SAMPLE_RATE, numberOfChannels: 2 });
    buffer.copyToChannel(left, 0);
    buffer.copyToChannel(right, 1);
    await source.add(buffer);
    show(`Preparando la mezcla… ${Math.round((Math.min(start + length, total) / total) * 100)} %`);
  }
  await output.finalize();
  const bytes = output.target.buffer;
  if (!bytes) throw new Error("La codificación no produjo datos.");
  return new Blob([bytes], { type: mp3 ? "audio/mpeg" : "audio/webm" });
}

/** Voz, karaoke y metadatos tal cual, en un .zip (la carpeta de la toma, D3). */
async function zipTracks(take: StoredTake, voiceBlob: Blob, trackBlob: Blob): Promise<Blob> {
  const [voice, track] = await Promise.all([voiceBlob.arrayBuffer(), trackBlob.arrayBuffer()]);
  const zip = zipSync(
    {
      "voz.webm": [new Uint8Array(voice), { level: 0 }],
      "pista.webm": [new Uint8Array(track), { level: 0 }],
      "toma.json": new TextEncoder().encode(JSON.stringify(take, null, 2)),
    },
    { level: 6 },
  );
  return new Blob([zip], { type: "application/zip" });
}

function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function notifyBackground(message: BackgroundMessage): void {
  void chrome.runtime.sendMessage(message).catch(() => undefined);
}

async function run(): Promise<void> {
  if (retry) retry.hidden = true;
  const params = new URLSearchParams(location.search);
  const id = params.get("toma");
  const format = params.get("formato");
  if (!id || !isDownloadFormat(format)) {
    show("Falta la toma o el formato de la descarga.");
    return;
  }
  try {
    const db = await openTakesDb();
    const take = await getTake(db, id);
    const [voiceBlob, trackBlob] = await Promise.all([getAudio(db, id, "voz"), getAudio(db, id, "pista")]);
    if (!take || !voiceBlob || !trackBlob) {
      show("Esa toma ya no está guardada en el Estudio.");
      return;
    }
    document.title = `Descargar «${take.name}» · Repertorio Vocal`;
    show(`Preparando ${FORMAT_LABEL[format]} de «${take.name}»…`);

    const blob =
      format === "voz"
        ? voiceBlob
        : format === "pistas"
          ? await zipTracks(take, voiceBlob, trackBlob)
          : await renderMix(take, voiceBlob, trackBlob, format === "mezcla-mp3");
    const fileName = fileNameFor(take.name, format);
    triggerDownload(blob, fileName);
    await markDownloaded(db, id, Date.now());
    notifyBackground({ target: "background", type: "download:done" });
    show(`Descargado: ${fileName}. Esta pestaña se cierra sola.`);
    setTimeout(() => window.close(), CLOSE_DELAY_MS);
  } catch (error) {
    show(`No se pudo preparar la descarga: ${error instanceof Error ? error.message : String(error)}`);
    if (retry) {
      retry.textContent = "Reintentar";
      retry.hidden = false;
    }
  }
}

retry?.addEventListener("click", () => void run());
void run();
