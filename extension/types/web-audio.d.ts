// Chrome ≥110 permite crear un AudioContext sin dispositivo de salida.
// lib.dom de TypeScript aún no lo incluye.
interface AudioSinkOptions {
  type: "none";
}

interface AudioContextOptions {
  sinkId?: string | AudioSinkOptions;
}

// Restricciones heredadas de Chrome para capturar una pestaña con el streamId de tabCapture.
interface MediaTrackConstraints {
  mandatory?: {
    chromeMediaSource: "tab";
    chromeMediaSourceId: string;
  };
}

// AudioContext.setSinkId (Chrome ≥110): elegir el dispositivo de salida del contexto.
interface AudioContext {
  setSinkId(sinkId: string | AudioSinkOptions): Promise<void>;
}
