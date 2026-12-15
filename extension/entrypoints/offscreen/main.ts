// Documento offscreen: único lugar donde se abre el micrófono (SPEC-02 §3).
// Aquí solo existe chrome.runtime: la elección y memoria de la entrada viven en el panel.
import { peak, rms } from "@/lib/audio-level";
import { arrayBufferToBase64 } from "@/lib/base64";
import type { AudioInput } from "@/lib/devices";
import { isMessageFor, micErrorMessage, type ContentMessage } from "@/lib/messages";

const LEVEL_INTERVAL_MS = 50;
const TEST_DURATION_MS = 5000;
/** Margen para no reintentar en bucle si el dispositivo falla seguido. */
const RECOVERY_COOLDOWN_MS = 5000;

let stream: MediaStream | null = null;
let audioContext: AudioContext | null = null;
let levelTimer: number | null = null;
let recorder: MediaRecorder | null = null;
let currentDeviceId: string | null = null;
/** Audio de la pestaña (karaoke) y el contexto que lo vuelve a reproducir (SPEC-03 §4). */
let tabStream: MediaStream | null = null;
let playbackContext: AudioContext | null = null;
let lastRecovery = 0;

function send(message: ContentMessage): void {
  void chrome.runtime.sendMessage(message).catch(() => {
    // Nadie escucha (el panel se cerró): se ignora.
  });
}

function stopInput(): void {
  if (levelTimer !== null) window.clearInterval(levelTimer);
  levelTimer = null;
  if (recorder && recorder.state !== "inactive") recorder.stop();
  recorder = null;
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
  void audioContext?.close();
  audioContext = null;
}

async function listInputs(): Promise<void> {
  const all = await navigator.mediaDevices.enumerateDevices();
  const inputs: AudioInput[] = all
    .filter((device) => device.kind === "audioinput")
    .map((device) => ({ deviceId: device.deviceId, label: device.label }));
  // Sin permiso, Chrome devuelve las entradas sin nombre.
  if (inputs.length > 0 && inputs.every((input) => input.label === "")) {
    send({ target: "content", type: "mic:permission-needed" });
    return;
  }
  send({ target: "content", type: "mic:devices", devices: inputs });
}

/**
 * El dispositivo de audio se reinició o desconectó (p. ej. Windows cambió la frecuencia de
 * muestreo de la interfaz). Se reabre la entrada una vez; si vuelve a fallar enseguida, se avisa.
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
  stopInput();
  currentDeviceId = deviceId;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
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

  // Sin salida: el contexto solo mide la entrada, así no depende del dispositivo de reproducción.
  audioContext = new AudioContext({ sinkId: { type: "none" } });
  audioContext.addEventListener("error", onAudioDeviceError);
  // El offscreen no recibe gestos del usuario: el contexto puede nacer suspendido
  // y el analizador solo vería silencio.
  if (audioContext.state === "suspended") await audioContext.resume();
  const analyser = audioContext.createAnalyser();
  analyser.fftSize = 2048;
  // No se conecta a la salida: lo que entra no se reproduce.
  audioContext.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);

  levelTimer = window.setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    send({ target: "content", type: "mic:level", rms: rms(samples), peak: peak(samples) });
  }, LEVEL_INTERVAL_MS);
}

function preferredMimeType(): string {
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

function startTest(): void {
  if (!stream || (recorder && recorder.state !== "inactive")) return;
  const mimeType = preferredMimeType();
  const current = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks: Blob[] = [];
  current.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };
  current.onstop = () => {
    const blob = new Blob(chunks, { type: current.mimeType });
    void blob.arrayBuffer().then((buffer) => {
      send({
        target: "content",
        type: "mic:test:result",
        base64: arrayBufferToBase64(buffer),
        mimeType: current.mimeType,
      });
    });
  };
  recorder = current;
  current.start();
  window.setTimeout(() => {
    if (current.state !== "inactive") current.stop();
  }, TEST_DURATION_MS);
}

function stopCapture(): void {
  tabStream?.getTracks().forEach((track) => track.stop());
  tabStream = null;
  void playbackContext?.close();
  playbackContext = null;
}

/**
 * Al capturar la pestaña, Chrome la silencia: el karaoke se vuelve a reproducir aquí
 * para que el usuario lo siga oyendo (y, en SPEC-03, por la salida que elija).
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
      message: "No se pudo capturar el audio de la pestaña. Cierra el Estudio y vuelve a abrirlo con el icono de la barra.",
    });
    return;
  }
  playbackContext = new AudioContext();
  if (playbackContext.state === "suspended") await playbackContext.resume();
  playbackContext.createMediaStreamSource(tabStream).connect(playbackContext.destination);
  send({ target: "content", type: "capture:status", state: "habilitada", message: null });
}

chrome.runtime.onMessage.addListener((message: unknown) => {
  if (!isMessageFor(message, "offscreen")) return;
  switch (message.type) {
    case "mic:start":
    case "mic:refresh":
      void listInputs();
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
  }
});

navigator.mediaDevices.addEventListener("devicechange", () => {
  void listInputs();
});

window.addEventListener("pagehide", () => {
  stopInput();
  stopCapture();
});
