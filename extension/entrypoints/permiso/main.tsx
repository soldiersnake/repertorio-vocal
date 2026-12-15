import { useState } from "react";
import ReactDOM from "react-dom/client";
import { Loader2, Mic } from "lucide-react";
import "@/assets/tokens.css";
import "./style.css";

type Status = "idle" | "asking" | "granted" | "denied";

function PermissionPage() {
  const [status, setStatus] = useState<Status>("idle");

  async function requestMic() {
    setStatus("asking");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      setStatus("granted");
      void chrome.runtime.sendMessage({ target: "background", type: "permission:granted" });
    } catch {
      setStatus("denied");
    }
  }

  return (
    <main>
      <h1>Permiso de micrófono</h1>
      <p>
        Repertorio Vocal necesita acceso a tu micrófono para medir tu entrada y grabarte mientras
        ensayas. El audio se queda en tu ordenador: no se envía a ningún servidor.
      </p>

      {status === "granted" ? (
        <p role="status" className="ok">
          Listo. Ya puedes cerrar esta pestaña y volver a YouTube.
        </p>
      ) : (
        <button type="button" onClick={requestMic} disabled={status === "asking"}>
          {status === "asking" ? (
            <Loader2 aria-hidden size={18} strokeWidth={1.75} className="spin" />
          ) : (
            <Mic aria-hidden size={18} strokeWidth={1.75} />
          )}
          {status === "asking" ? "Esperando tu respuesta…" : "Permitir micrófono"}
        </button>
      )}

      {status === "denied" ? (
        <p role="alert" className="error">
          No se concedió el permiso. Para activarlo, pulsa el icono de la izquierda de la barra de
          direcciones, busca «Micrófono», elige «Permitir» y vuelve a pulsar el botón.
        </p>
      ) : null}
    </main>
  );
}

const root = document.getElementById("root");
if (root) ReactDOM.createRoot(root).render(<PermissionPage />);
