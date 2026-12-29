// Documento offscreen: único lugar donde se abren el micrófono y la captura de la pestaña
// (D-52). Aquí solo existe chrome.runtime: la memoria de dispositivos vive en el panel.
import { peak, rms } from "@/lib/audio-level";
import type { AudioDevice } from "@/lib/devices";
import {
  isMessageFor,
  micErrorMessage,
  type ContentMessage,
  type PlaybackSource,
} from "@/lib/messages";
import {
  clampGain,
  clampLatency,
  DEFAULT_MIX,
  delaysWithLatency,
  measuredLatencyMs,
  type MixSettings,
} from "@/lib/mix-settings";
import { alignmentDelays } from "@/lib/take";
import { sortTakes, toSummary, validateTakeName, type StoredTake } from "@/lib/takes";
import {
  deleteTake,
  getAudio,
  getTake,
  listTakes,
  openTakesDb,
  purgeExpired,
  renameTake,
  saveTake,
  setKeep,
  setMix,
  takesUsage,
} from "@/lib/takes-db";

const LEVEL_INTERVAL_MS = 50;
const PROGRESS_INTERVAL_MS = 250;
const TEST_DURATION_MS = 5000;
/** Margen para no reintentar en bucle si el dispositivo falla seguido. */
const RECOVERY_COOLDOWN_MS = 5000;
/** Pequeño margen para programar el arranque simultáneo de las dos pistas. */
const PLAYBACK_LEAD_S = 0.1;

// ── Estado ──────────────────────────────────────────────────────────────

/** Entrada: micrófono y su medidor (contexto sin salida, SPEC-02). */
let micStream: MediaStream | null = null;
let meterContext: AudioContext | null = null;
let levelTimer: number | null = null;
let currentDeviceId: string | null = null;
let lastRecovery = 0;

/** Salida: un contexto que suena por el dispositivo elegido (D12). */
let playbackContext: AudioContext | null = null;
let outputDeviceId = "";

/** Karaoke capturado de la pestaña, que vuelve a sonar por la salida elegida. */
let tabStream: MediaStream | null = null;
let tabSource: MediaStreamAudioSourceNode | null = null;

/** Grabaciones en curso y resultados en memoria. */
let testRecorder: MediaRecorder | null = null;
let testBuffer: AudioBuffer | null = null;

type TakeRecording = { voice: MediaRecorder; track: MediaRecorder };
let recording: TakeRecording | null = null;

type Take = {
  /** null mientras no esté guardada (o si guardar falló). */
  id: string | null;
  name: string;
  voice: AudioBuffer;
  track: AudioBuffer;
  /** Segundos de retardo de cada pista, medidos al grabar. */
  delays: { voice: number; track: number };
  /** Volumen de cada pista y sincronía de la voz (SPEC-05). */
  mix: MixSettings;
  /** Retraso del equipo medido al grabar (SPEC-05.1 L2). */
  measuredLatencyMs: number;
};
let lastTake: Take | null = null;

/** Reproducción en curso. */
type Playback = {
  source: PlaybackSource;
  nodes: AudioBufferSourceNode[];
  voiceGain: GainNode | null;
  trackGain: GainNode | null;
  timer: number;
  /** Momento del contexto que corresponde a la posición `offset` de la toma. */
  t0: number;
  offset: number;
};
/** Cambio de sincronía pendiente de aplicar (se espera a que el usuario suelte). */
let latencyRestart: number | null = null;
const LATENCY_RESTART_MS = 200;
/** Constante de tiempo de la rampa de volumen: ~30 ms, sin clics. */
const GAIN_RAMP_S = 0.01;
let playback: Playback | null = null;

/**
 * Tomas guardadas (SPEC-04). La base se abre una vez; al arrancar se pide almacenamiento
 * persistente y se borran las tomas caducadas, antes de atender ninguna lista.
 */
const ready: Promise<IDBDatabase> = (async () => {
  void navigator.storage.persist().catch(() => false);
  const db = await openTakesDb();
  await purgeExpired(db, Date.now()).catch(() => 0);
  return db;
})();

// ── Utilidades ──────────────────────────────────────────────────────────

function send(message: ContentMessage): void {
  void chrome.runtime.sendMessage(message).catch(() => {
    // Nadie escucha (el panel se cerró): se ignora.
  });
}

function toDevice(device: MediaDeviceInfo): AudioDevice {
  return { deviceId: device.deviceId, label: device.label, groupId: device.groupId };
}

function preferredMimeType(): string {
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

function createRecorder(stream: MediaStream): MediaRecorder {
  const mimeType = preferredMimeType();
  return new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
}

/** Graba hasta que se pare y devuelve el audio completo. */
function collect(recorder: MediaRecorder): Promise<Blob> {
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };
  return new Promise((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType }));
  });
}

async function applyOutput(deviceId: string): Promise<void> {
  outputDeviceId = deviceId;
  if (!playbackContext) return;
  try {
    await playbackContext.setSinkId(deviceId === "default" ? "" : deviceId);
  } catch {
    outputDeviceId = "";
    await playbackContext.setSinkId("").catch(() => undefined);
    send({
      target: "content",
      type: "mic:error",
      message: "No se pudo usar esa salida de audio. Usamos la predeterminada.",
    });
  }
}

/**
 * La salida desapareció (auriculares desconectados, Bluetooth que cambia de modo): Chrome deja el
 * contexto muerto. Se crea otro en la misma salida y el karaoke en vivo vuelve a sonar.
 */
function onPlaybackDeviceError(): void {
  stopPlayback(true);
  tabSource?.disconnect();
  tabSource = null;
  const dead = playbackContext;
  playbackContext = null;
  void dead?.close().catch(() => undefined);
  void ensurePlaybackContext().then((context) => {
    if (!tabStream || tabSource) return;
    tabSource = context.createMediaStreamSource(tabStream);
    tabSource.connect(context.destination);
  });
}

async function ensurePlaybackContext(): Promise<AudioContext> {
  if (!playbackContext) {
    playbackContext = new AudioContext();
    playbackContext.addEventListener("error", onPlaybackDeviceError);
    if (outputDeviceId) await applyOutput(outputDeviceId);
  }
  if (playbackContext.state === "suspended") await playbackContext.resume();
  return playbackContext;
}

async function decode(blob: Blob): Promise<AudioBuffer> {
  const context = await ensurePlaybackContext();
  return context.decodeAudioData(await blob.arrayBuffer());
}

// ── Dispositivos ────────────────────────────────────────────────────────

async function listDevices(): Promise<void> {
  const all = await navigator.mediaDevices.enumerateDevices();
  const inputs = all.filter((d) => d.kind === "audioinput").map(toDevice);
  const outputs = all.filter((d) => d.kind === "audiooutput").map(toDevice);
  // Sin permiso, Chrome devuelve los dispositivos sin nombre.
  if (inputs.length > 0 && inputs.every((input) => input.label === "")) {
    send({ target: "content", type: "mic:permission-needed" });
    return;
  }
  send({ target: "content", type: "mic:devices", devices: inputs });
  send({ target: "content", type: "output:devices", devices: outputs });
}

// ── Entrada y medidor ───────────────────────────────────────────────────

function stopInput(): void {
  if (levelTimer !== null) window.clearInterval(levelTimer);
  levelTimer = null;
  micStream?.getTracks().forEach((track) => track.stop());
  micStream = null;
  void meterContext?.close();
  meterContext = null;
}

/**
 * El dispositivo de entrada se reinició o desconectó (p. ej. Windows cambió la frecuencia de
 * muestreo de la interfaz). Se reabre una vez; si vuelve a fallar enseguida, se avisa.
 */
function onAudioDeviceError(): void {
  const deviceId = currentDeviceId;
  stopInput();
  const now = Date.now();
  if (deviceId && now - lastRecovery > RECOVERY_COOLDOWN_MS) {
    lastRecovery = now;
    void selectInput(deviceId);
    return;
  }
  send({
    target: "content",
    type: "mic:error",
    message:
      "El dispositivo de audio se reinició o se desconectó. Vuelve a elegir la entrada o pulsa «Actualizar».",
  });
}

async function selectInput(deviceId: string): Promise<void> {
  if (recording) return; // No se cambia de micrófono a mitad de una toma.
  stopInput();
  currentDeviceId = deviceId;
  try {
    micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: { exact: deviceId },
        // D8: sin procesado de videollamada, para no estropear el timbre.
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1,
      },
    });
  } catch (error) {
    const name = error instanceof DOMException ? error.name : "";
    if (name === "NotAllowedError") send({ target: "content", type: "mic:permission-needed" });
    else send({ target: "content", type: "mic:error", message: micErrorMessage(name) });
    return;
  }

  // Sin salida: este contexto solo mide la entrada, así no depende del dispositivo de reproducción.
  meterContext = new AudioContext({ sinkId: { type: "none" } });
  meterContext.addEventListener("error", onAudioDeviceError);
  // El offscreen no recibe gestos del usuario: el contexto puede nacer suspendido.
  if (meterContext.state === "suspended") await meterContext.resume();
  const analyser = meterContext.createAnalyser();
  analyser.fftSize = 2048;
  meterContext.createMediaStreamSource(micStream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);

  levelTimer = window.setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    send({ target: "content", type: "mic:level", rms: rms(samples), peak: peak(samples) });
  }, LEVEL_INTERVAL_MS);
}

// ── Captura del karaoke ─────────────────────────────────────────────────

function stopCapture(): void {
  tabSource?.disconnect();
  tabSource = null;
  tabStream?.getTracks().forEach((track) => track.stop());
  tabStream = null;
}

/**
 * Al capturar la pestaña, Chrome la silencia: el karaoke se vuelve a reproducir aquí,
 * por la salida que elija el usuario.
 */
async function startCapture(streamId: string): Promise<void> {
  stopCapture();
  try {
    // Restricciones heredadas de Chrome (`mandatory`) que exige la captura de pestañas.
    tabStream = await navigator.mediaDevices.getUserMedia({
      audio: { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: streamId } },
      video: false,
    });
  } catch {
    send({
      target: "content",
      type: "capture:status",
      state: "error",
      message:
        "No se pudo capturar el audio de la pestaña. Cierra el Estudio y vuelve a abrirlo con el icono de la barra.",
    });
    return;
  }
  const context = await ensurePlaybackContext();
  tabSource = context.createMediaStreamSource(tabStream);
  tabSource.connect(context.destination);
  send({ target: "content", type: "capture:status", state: "habilitada", message: null });
}

// ── Prueba de micrófono ─────────────────────────────────────────────────

function startTest(): void {
  if (!micStream || recording || (testRecorder && testRecorder.state !== "inactive")) return;
  stopPlayback(true);
  const recorder = createRecorder(micStream);
  testRecorder = recorder;
  void collect(recorder)
    .then(decode)
    .then((buffer) => {
      testBuffer = buffer;
      send({ target: "content", type: "mic:test:result", durationMs: buffer.duration * 1000 });
    })
    .catch(() => {
      send({ target: "content", type: "mic:error", message: "No se pudo preparar la prueba. Inténtalo de nuevo." });
    });
  recorder.start();
  window.setTimeout(() => {
    if (recorder.state !== "inactive") recorder.stop();
  }, TEST_DURATION_MS);
}

// ── Toma: voz + karaoke ─────────────────────────────────────────────────

/**
 * Lo que Chrome sabe del retraso del equipo (SPEC-05.1 L2): el karaoke suena en tus auriculares a
 * través del Estudio (latencia de salida) y tu voz tarda en llegar (latencia de entrada). No incluye
 * todo el camino (la captura de la pestaña, por ejemplo), así que es un punto de partida.
 */
function measureLatency(): number {
  const output = playbackContext ? playbackContext.outputLatency : 0;
  const base = playbackContext ? playbackContext.baseLatency : 0;
  const settings = micStream?.getAudioTracks()[0]?.getSettings();
  const input: unknown = settings ? Reflect.get(settings, "latency") : undefined;
  return measuredLatencyMs(output, base, typeof input === "number" ? input : 0);
}

function startTake(videoId: string | null, videoTitle: string, startSecond: number, latencyMs: number | null): void {
  if (recording) return;
  if (!micStream) {
    send({ target: "content", type: "take:error", message: "Elige una entrada de audio antes de grabar." });
    return;
  }
  if (!tabStream) {
    send({
      target: "content",
      type: "take:error",
      message: "El karaoke no está conectado. Pulsa el icono de Repertorio Vocal en la barra de Chrome.",
    });
    return;
  }
  stopPlayback(true);
  const measured = measureLatency();
  const voice = createRecorder(micStream);
  const track = createRecorder(tabStream);
  const voiceDone = collect(voice);
  const trackDone = collect(track);

  // Arrancan en la misma tarea; se guarda el instante de cada uno para alinearlos al reproducir.
  const voiceStart = performance.now();
  voice.start();
  const trackStart = performance.now();
  track.start();
  recording = { voice, track };

  void Promise.all([voiceDone, trackDone])
    .then(async ([voiceBlob, trackBlob]) => {
      const [voiceBuffer, trackBuffer] = await Promise.all([decode(voiceBlob), decode(trackBlob)]);
      const delays = alignmentDelays(voiceStart, trackStart);
      const durationMs = Math.max(voiceBuffer.duration, trackBuffer.duration) * 1000;
      // L3: la sincronía guardada por el usuario manda; si no hay, el retraso medido.
      const mix: MixSettings = { ...DEFAULT_MIX, latencyMs: clampLatency(latencyMs ?? measured) };
      const take: Take = {
        id: null,
        name: "Toma sin guardar",
        voice: voiceBuffer,
        track: trackBuffer,
        delays,
        mix,
        measuredLatencyMs: measured,
      };
      lastTake = take;
      try {
        const saved = await saveTake(
          await ready,
          {
            videoId,
            videoTitle,
            createdAt: Date.now(),
            durationMs,
            startSecond,
            voiceDelayMs: delays.voice * 1000,
            trackDelayMs: delays.track * 1000,
            latencyMs: mix.latencyMs,
            measuredLatencyMs: measured,
            voiceMime: voiceBlob.type,
            trackMime: trackBlob.type,
          },
          voiceBlob,
          trackBlob,
        );
        take.id = saved.id;
        take.name = saved.name;
        send({
          target: "content",
          type: "take:ready",
          take: { id: saved.id, name: saved.name, durationMs, measuredLatencyMs: measured, ...mix },
        });
        void sendList(videoId);
      } catch (error) {
        send({
          target: "content",
          type: "take:ready",
          take: { id: null, name: take.name, durationMs, measuredLatencyMs: measured, ...mix },
        });
        send({ target: "content", type: "take:save-error", message: saveErrorMessage(error) });
      }
    })
    .catch(() => {
      send({ target: "content", type: "take:error", message: "No se pudo preparar la toma. Vuelve a grabarla." });
    });
}

/** Pausa y reanuda los dos grabadores en la misma tarea, así siguen alineados. */
function pauseTake(): void {
  if (!recording) return;
  const { voice, track } = recording;
  if (voice.state === "recording") voice.pause();
  if (track.state === "recording") track.pause();
}

function resumeTake(): void {
  if (!recording) return;
  const { voice, track } = recording;
  if (voice.state === "paused") voice.resume();
  if (track.state === "paused") track.resume();
}

function stopTake(): void {
  if (!recording) return;
  const { voice, track } = recording;
  recording = null;
  if (voice.state !== "inactive") voice.stop();
  if (track.state !== "inactive") track.stop();
}

// ── Reproducción ────────────────────────────────────────────────────────

/** Para lo que suene. Con `notify`, avisa al panel para que su botón vuelva a «Reproducir». */
function stopPlayback(notify = false): void {
  if (!playback) return;
  const { source } = playback;
  window.clearInterval(playback.timer);
  playback.nodes.forEach((node) => {
    node.onended = null;
    try {
      node.stop();
    } catch {
      // Ya estaba parado.
    }
    node.disconnect();
  });
  playback = null;
  if (notify) send({ target: "content", type: "playback:ended", source });
}

/**
 * Arranca una pista que empieza `delay` segundos después del inicio de la toma, de forma que
 * en el instante `t0` suene la posición `offset` de la toma.
 */
function startSource(
  context: AudioContext,
  buffer: AudioBuffer,
  t0: number,
  delay: number,
  offset: number,
  gain?: GainNode,
) {
  const node = context.createBufferSource();
  node.buffer = buffer;
  if (gain) node.connect(gain).connect(context.destination);
  else node.connect(context.destination);
  node.start(t0 + Math.max(0, delay - offset), Math.max(0, offset - delay));
  return node;
}

function gainNode(context: AudioContext, value: number): GainNode {
  const gain = context.createGain();
  gain.gain.value = value;
  return gain;
}

/** Reproduce la prueba o la toma desde `offset` segundos (para reanudar tras cambiar la sincronía). */
async function play(source: PlaybackSource, offset = 0): Promise<void> {
  stopPlayback(true);
  const context = await ensurePlaybackContext();
  const t0 = context.currentTime + PLAYBACK_LEAD_S;
  const nodes: AudioBufferSourceNode[] = [];
  let voiceGain: GainNode | null = null;
  let trackGain: GainNode | null = null;
  let durationS: number;

  if (source === "test") {
    if (!testBuffer) return;
    nodes.push(startSource(context, testBuffer, t0, 0, offset));
    durationS = testBuffer.duration;
  } else {
    if (!lastTake) return;
    const { voice, track, delays, mix } = lastTake;
    const d = delaysWithLatency(delays.voice, delays.track, mix.latencyMs);
    voiceGain = gainNode(context, mix.voiceGain);
    trackGain = gainNode(context, mix.trackGain);
    durationS = Math.max(voice.duration + d.voice, track.duration + d.track);
    if (offset < voice.duration + d.voice) nodes.push(startSource(context, voice, t0, d.voice, offset, voiceGain));
    if (offset < track.duration + d.track) nodes.push(startSource(context, track, t0, d.track, offset, trackGain));
  }
  if (nodes.length === 0) {
    // Se pidió un punto pasado el final: para el panel, la toma terminó.
    send({ target: "content", type: "playback:ended", source });
    return;
  }

  const timer = window.setInterval(() => {
    const position = Math.min(Math.max(0, offset + context.currentTime - t0), durationS);
    send({
      target: "content",
      type: "playback:progress",
      source,
      positionMs: position * 1000,
      durationMs: durationS * 1000,
    });
  }, PROGRESS_INTERVAL_MS);

  let pending = nodes.length;
  nodes.forEach((node) => {
    node.onended = () => {
      pending -= 1;
      if (pending === 0) stopPlayback(true);
    };
  });

  playback = { source, nodes, voiceGain, trackGain, timer, t0, offset };
}

/** Posición actual de la reproducción de la toma, en segundos. */
function currentOffset(): number {
  if (!playback || !playbackContext) return 0;
  return Math.max(0, playback.offset + playbackContext.currentTime - playback.t0);
}

/**
 * Mezcla en caliente (SPEC-05): el volumen cambia al momento con una rampa corta; la sincronía
 * reanuda la reproducción en el mismo punto cuando el usuario deja de moverla.
 */
function applyMix(next: MixSettings): void {
  if (!lastTake) return;
  const mix: MixSettings = {
    voiceGain: clampGain(next.voiceGain),
    trackGain: clampGain(next.trackGain),
    latencyMs: clampLatency(next.latencyMs),
  };
  const latencyChanged = mix.latencyMs !== lastTake.mix.latencyMs;
  lastTake.mix = mix;
  if (playback?.source !== "take" || !playbackContext) return;
  const now = playbackContext.currentTime;
  playback.voiceGain?.gain.setTargetAtTime(mix.voiceGain, now, GAIN_RAMP_S);
  playback.trackGain?.gain.setTargetAtTime(mix.trackGain, now, GAIN_RAMP_S);
  if (latencyChanged) {
    if (latencyRestart !== null) window.clearTimeout(latencyRestart);
    latencyRestart = window.setTimeout(() => {
      latencyRestart = null;
      if (playback?.source !== "take") return;
      // Sin avisar de «fin»: para el panel la reproducción sigue, en el mismo punto.
      const offset = currentOffset();
      stopPlayback(false);
      void play("take", offset);
    }, LATENCY_RESTART_MS);
  }
}

/** Salta a otro punto sin avisar de fin: para el panel la reproducción sigue (SPEC-05.1 N1). */
function seekPlayback(offset: number): void {
  if (!playback) return;
  const { source } = playback;
  stopPlayback(false);
  void play(source, Math.max(0, offset));
}

/** Pausa (N3): para el sonido y devuelve la posición para reanudar desde ahí. */
function pausePlayback(): void {
  if (!playback) return;
  const { source } = playback;
  const positionMs = Math.round(currentOffset() * 1000);
  stopPlayback(false);
  send({ target: "content", type: "playback:paused", source, positionMs });
}

async function saveMix(id: string, mix: MixSettings): Promise<void> {
  const updated = await setMix(await ready, id, mix);
  if (updated && lastTake?.id === id) lastTake.mix = { ...mix };
}

// ── Tomas guardadas ─────────────────────────────────────────────────────

function saveErrorMessage(error: unknown): string {
  if (error instanceof DOMException && error.name === "QuotaExceededError") {
    return "No se pudo guardar la toma: no queda espacio. Borra tomas antiguas. Puedes escucharla mientras el panel siga abierto.";
  }
  return "No se pudo guardar la toma. Puedes escucharla mientras el panel siga abierto.";
}

async function freeBytes(): Promise<number | null> {
  try {
    const { quota, usage } = await navigator.storage.estimate();
    return quota === undefined || usage === undefined ? null : Math.max(0, quota - usage);
  } catch {
    return null;
  }
}

/** Manda al panel las tomas del video y los totales de todas. */
async function sendList(videoId: string | null): Promise<void> {
  try {
    const db = await ready;
    const now = Date.now();
    const [takes, usage, free] = await Promise.all([listTakes(db, videoId), takesUsage(db, now), freeBytes()]);
    send({
      target: "content",
      type: "takes:list:result",
      videoId,
      takes: sortTakes(takes).map(toSummary),
      usage: { ...usage, freeBytes: free },
    });
  } catch {
    send({ target: "content", type: "take:error", message: "No se pudieron leer las tomas guardadas." });
  }
}

/** Deja una toma guardada lista en el reproductor. */
async function loadTake(id: string): Promise<void> {
  stopPlayback(true);
  const db = await ready;
  const stored: StoredTake | null = await getTake(db, id);
  const [voiceBlob, trackBlob] = await Promise.all([getAudio(db, id, "voz"), getAudio(db, id, "pista")]);
  if (!stored || !voiceBlob || !trackBlob) {
    send({ target: "content", type: "take:error", message: "Esa toma ya no está guardada." });
    return;
  }
  try {
    const [voice, track] = await Promise.all([decode(voiceBlob), decode(trackBlob)]);
    lastTake = {
      id,
      name: stored.name,
      voice,
      track,
      delays: { voice: stored.voiceDelayMs / 1000, track: stored.trackDelayMs / 1000 },
      mix: { voiceGain: stored.voiceGain, trackGain: stored.trackGain, latencyMs: stored.latencyMs },
      measuredLatencyMs: stored.measuredLatencyMs,
    };
    send({
      target: "content",
      type: "take:ready",
      take: {
        id,
        name: stored.name,
        durationMs: stored.durationMs,
        voiceGain: stored.voiceGain,
        trackGain: stored.trackGain,
        latencyMs: stored.latencyMs,
        measuredLatencyMs: stored.measuredLatencyMs,
      },
    });
  } catch {
    send({ target: "content", type: "take:error", message: "No se pudo abrir esa toma." });
  }
}

async function changeTake(id: string, change: (db: IDBDatabase) => Promise<StoredTake | null>): Promise<void> {
  const db = await ready;
  const updated = await change(db);
  if (updated && lastTake?.id === id) lastTake.name = updated.name;
  if (updated) await sendList(updated.videoId);
}

async function removeTake(id: string): Promise<void> {
  const db = await ready;
  const stored = await getTake(db, id);
  if (lastTake?.id === id) {
    stopPlayback(true);
    lastTake = null;
  }
  await deleteTake(db, id);
  await sendList(stored ? stored.videoId : null);
}

// ── Mensajes ────────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message: unknown) => {
  if (!isMessageFor(message, "offscreen")) return;
  switch (message.type) {
    case "mic:start":
    case "mic:refresh":
      void listDevices();
      break;
    case "mic:select":
      void selectInput(message.deviceId);
      break;
    case "mic:test:start":
      startTest();
      break;
    case "capture:start":
      void startCapture(message.streamId);
      break;
    case "capture:stop":
      stopCapture();
      break;
    case "output:select":
      void ensurePlaybackContext().then(() => applyOutput(message.deviceId));
      break;
    case "take:start":
      startTake(message.videoId, message.videoTitle, message.startSecond, message.latencyMs);
      break;
    case "take:pause":
      pauseTake();
      break;
    case "take:resume":
      resumeTake();
      break;
    case "take:stop":
      stopTake();
      break;
    case "playback:play":
      void play(message.source, (message.fromMs ?? 0) / 1000);
      break;
    case "playback:seek":
      seekPlayback(message.positionMs / 1000);
      break;
    case "playback:pause":
      pausePlayback();
      break;
    case "playback:mix":
      applyMix(message.mix);
      break;
    case "take:mix":
      void saveMix(message.id, message.mix);
      break;
    case "playback:stop":
      stopPlayback(true);
      break;
    case "takes:list":
      void sendList(message.videoId);
      break;
    case "take:load":
      void loadTake(message.id);
      break;
    case "take:rename": {
      const check = validateTakeName(message.name);
      if (check.ok) void changeTake(message.id, (db) => renameTake(db, message.id, check.name));
      break;
    }
    case "take:keep":
      void changeTake(message.id, (db) => setKeep(db, message.id, message.keep));
      break;
    case "take:delete":
      void removeTake(message.id);
      break;
  }
});

navigator.mediaDevices.addEventListener("devicechange", () => {
  void listDevices();
});

window.addEventListener("pagehide", () => {
  stopTake();
  stopPlayback();
  stopInput();
  stopCapture();
  void playbackContext?.close();
});
