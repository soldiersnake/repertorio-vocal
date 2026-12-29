import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { Download, Pencil, Star, Trash2 } from "lucide-react";
import { isMessageFor, type TakesUsageInfo } from "@/lib/messages";
import { STORAGE } from "@/lib/storage-keys";
import { formatDuration } from "@/lib/take";
import {
  formatBytes,
  isLowSpace,
  MAX_NAME_LENGTH,
  retention,
  retentionLabel,
  validateTakeName,
  type DownloadFormat,
  type TakeSummary,
} from "@/lib/takes";
import { send } from "./messaging";
import { currentVideoId } from "./youtube-video";

type TakesListProps = {
  selectedId: string | null;
  onSelect: (take: TakeSummary) => void;
  onDeleted: (id: string) => void;
};

const DOWNLOADS: readonly { format: DownloadFormat; label: string }[] = [
  { format: "mezcla", label: "Mezcla (.webm)" },
  { format: "mezcla-mp3", label: "Mezcla (MP3)" },
  { format: "voz", label: "Solo mi voz" },
  { format: "pistas", label: "Pistas separadas (.zip)" },
];

/** Alto aproximado del menú de descarga (4 opciones de 36 px y márgenes). */
const MENU_HEIGHT_PX = 160;

/** Tomas guardadas de la canción abierta: escuchar, ★, descargar, renombrar y borrar (SPEC-04 §5.3). */
export function TakesList({ selectedId, onSelect, onDeleted }: TakesListProps) {
  const [takes, setTakes] = useState<TakeSummary[] | null>(null);
  const [usage, setUsage] = useState<TakesUsageInfo | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  /** Posición del menú respecto a la ventana: así no lo recorta la lista con scroll. */
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const [noticeSeen, setNoticeSeen] = useState(true);
  /** Momento de la última lista: base para «se borra en N días». */
  const [now, setNow] = useState(() => Date.now());
  const menuRef = useRef<HTMLUListElement>(null);

  const request = useCallback(() => {
    send({ target: "offscreen", type: "takes:list", videoId: currentVideoId() });
  }, []);

  useEffect(() => {
    function onMessage(message: unknown) {
      if (!isMessageFor(message, "content")) return;
      if (message.type === "takes:list:result") {
        // Solo la lista del video que está abierto ahora.
        if (message.videoId !== currentVideoId()) return;
        setTakes(message.takes);
        setUsage(message.usage);
        setNow(Date.now());
      } else if (message.type === "takes:changed") {
        request();
      }
    }
    chrome.runtime.onMessage.addListener(onMessage);
    request();
    // Navegación entre videos dentro de YouTube: otra canción, otra lista.
    const onNavigate = () => {
      setTakes(null);
      setEditingId(null);
      setConfirmId(null);
      setMenuId(null);
      request();
    };
    window.addEventListener("yt-navigate-finish", onNavigate);
    void chrome.storage.local.get(STORAGE.uninstallNoticeSeen).then((stored) => {
      setNoticeSeen(stored[STORAGE.uninstallNoticeSeen] === true);
    });
    return () => {
      chrome.runtime.onMessage.removeListener(onMessage);
      window.removeEventListener("yt-navigate-finish", onNavigate);
    };
  }, [request]);

  // El menú de descarga se cierra con un clic fuera (dentro del Shadow DOM, por composedPath).
  useEffect(() => {
    if (!menuId) return;
    const onPointer = (event: PointerEvent) => {
      const path = event.composedPath();
      // El propio botón de Descargar abre y cierra el menú con su clic.
      const onToggle = path.some((node) => node instanceof HTMLElement && node.dataset.menuToggle !== undefined);
      if (menuRef.current && !path.includes(menuRef.current) && !onToggle) setMenuId(null);
    };
    // Si se desplaza la lista o el panel, o cambia la ventana, el menú quedaría suelto: se cierra.
    const close = () => setMenuId(null);
    window.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [menuId]);

  /** Abre el menú bajo el botón, alineado a su derecha; si no cabe debajo, encima. */
  function toggleMenu(id: string, button: HTMLElement) {
    if (menuId === id) {
      setMenuId(null);
      return;
    }
    const rect = button.getBoundingClientRect();
    const right = window.innerWidth - rect.right;
    const roomBelow = window.innerHeight - rect.bottom;
    setMenuStyle(
      roomBelow >= MENU_HEIGHT_PX + 8
        ? { top: rect.bottom + 4, right }
        : { bottom: window.innerHeight - rect.top + 4, right },
    );
    setMenuId(id);
  }

  function startRename(take: TakeSummary) {
    setConfirmId(null);
    setMenuId(null);
    setEditingId(take.id);
    setDraft(take.name);
    setNameError(null);
  }

  function saveRename(take: TakeSummary) {
    const check = validateTakeName(draft);
    if (!check.ok) {
      setNameError(check.message);
      return;
    }
    if (check.name !== take.name) send({ target: "offscreen", type: "take:rename", id: take.id, name: check.name });
    setEditingId(null);
    setNameError(null);
  }

  function onRenameKey(event: KeyboardEvent<HTMLInputElement>, take: TakeSummary) {
    if (event.key === "Enter") {
      event.preventDefault();
      saveRename(take);
    } else if (event.key === "Escape") {
      // Que Escape cancele el nombre y no cierre el panel.
      event.stopPropagation();
      setEditingId(null);
      setNameError(null);
    }
  }

  function download(take: TakeSummary, format: DownloadFormat) {
    setMenuId(null);
    send({ target: "background", type: "take:download", id: take.id, format });
  }

  function remove(take: TakeSummary) {
    setConfirmId(null);
    send({ target: "offscreen", type: "take:delete", id: take.id });
    onDeleted(take.id);
  }

  function dismissNotice() {
    setNoticeSeen(true);
    void chrome.storage.local.set({ [STORAGE.uninstallNoticeSeen]: true });
  }

  if (takes === null) return null;

  return (
    <section className="takes" aria-labelledby="rv-takes-title">
      <h3 id="rv-takes-title" className="group-title">
        Tomas de esta canción ({takes.length})
      </h3>

      {usage && usage.expiringSoon > 0 ? (
        <p className="caption notice" role="status">
          {usage.expiringSoon === 1
            ? "1 toma se borrará en los próximos días."
            : `${usage.expiringSoon} tomas se borrarán en los próximos días.`}{" "}
          Descarga o marca con ★ las que quieras conservar.
        </p>
      ) : null}

      {!noticeSeen && takes.length > 0 ? (
        <div className="caption notice">
          <p>
            Tus tomas se guardan en este navegador: se borran a los 30 días (salvo las marcadas con ★) y también si
            desinstalas la extensión. Descarga las que quieras guardar para siempre.
          </p>
          <button type="button" className="link-button" onClick={dismissNotice}>
            Entendido
          </button>
        </div>
      ) : null}

      {takes.length === 0 ? (
        <p className="caption">Aún no hay tomas de esta canción. Graba la primera.</p>
      ) : (
        <ul className="takes-list">
          {takes.map((take) => {
            const r = retention(take, now);
            const status = [
              formatDuration(take.durationMs),
              take.keep ? "★ Conservada" : null,
              take.downloadedAt ? "Descargada" : null,
              r.warn && r.daysLeft !== null ? retentionLabel(r.daysLeft) : null,
            ]
              .filter(Boolean)
              .join(" · ");
            const selected = take.id === selectedId;
            return (
              <li key={take.id} className={selected ? "take-row selected" : "take-row"}>
                {editingId === take.id ? (
                  <div className="take-edit">
                    <label className="visually-hidden" htmlFor={`rv-name-${take.id}`}>
                      Nombre de la toma
                    </label>
                    <input
                      id={`rv-name-${take.id}`}
                      type="text"
                      value={draft}
                      maxLength={MAX_NAME_LENGTH}
                      autoFocus
                      onChange={(event) => setDraft(event.target.value)}
                      onKeyDown={(event) => onRenameKey(event, take)}
                      onBlur={() => saveRename(take)}
                      aria-invalid={nameError !== null}
                    />
                    {nameError ? <p className="caption error">{nameError}</p> : null}
                  </div>
                ) : confirmId === take.id ? (
                  <div className="take-confirm" role="alertdialog" aria-label="Confirmar borrado">
                    <p className="caption">¿Borrar «{take.name}»? No se puede deshacer.</p>
                    <div className="take-confirm-actions">
                      <button type="button" className="danger" onClick={() => remove(take)}>
                        Borrar
                      </button>
                      <button type="button" className="secondary" onClick={() => setConfirmId(null)}>
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      className="take-main"
                      aria-current={selected}
                      title={take.name}
                      onClick={() => onSelect(take)}
                    >
                      <span className="take-name">{take.name}</span>
                      <span className="take-meta">{status}</span>
                    </button>
                    <div className="take-tools">
                      <button
                        type="button"
                        className={take.keep ? "icon-button small kept" : "icon-button small"}
                        aria-label={take.keep ? "Quitar ★ (dejar que caduque)" : "★ Conservar (no caduca)"}
                        title={take.keep ? "Quitar ★" : "Conservar"}
                        aria-pressed={take.keep}
                        onClick={() => send({ target: "offscreen", type: "take:keep", id: take.id, keep: !take.keep })}
                      >
                        <Star aria-hidden size={16} strokeWidth={1.75} fill={take.keep ? "currentColor" : "none"} />
                      </button>
                      <div className="menu-anchor">
                        <button
                          type="button"
                          className="icon-button small"
                          aria-label="Descargar"
                          title="Descargar"
                          aria-haspopup="menu"
                          aria-expanded={menuId === take.id}
                          data-menu-toggle
                          onClick={(event) => toggleMenu(take.id, event.currentTarget)}
                        >
                          <Download aria-hidden size={16} strokeWidth={1.75} />
                        </button>
                        {menuId === take.id ? (
                          <ul
                            ref={menuRef}
                            className="menu"
                            role="menu"
                            style={menuStyle}
                            onKeyDown={(event) => {
                              if (event.key === "Escape") {
                                event.stopPropagation();
                                setMenuId(null);
                              }
                            }}
                          >
                            {DOWNLOADS.map((option) => (
                              <li key={option.format} role="none">
                                <button type="button" role="menuitem" onClick={() => download(take, option.format)}>
                                  {option.label}
                                </button>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        className="icon-button small"
                        aria-label="Renombrar"
                        title="Renombrar"
                        onClick={() => startRename(take)}
                      >
                        <Pencil aria-hidden size={16} strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        className="icon-button small"
                        aria-label="Borrar"
                        title="Borrar"
                        onClick={() => {
                          setMenuId(null);
                          setConfirmId(take.id);
                        }}
                      >
                        <Trash2 aria-hidden size={16} strokeWidth={1.75} />
                      </button>
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {usage ? (
        <p className="caption">
          Tomas guardadas: {usage.takesCount} · {formatBytes(usage.bytes)}
        </p>
      ) : null}
      {usage && usage.freeBytes !== null && isLowSpace(usage.freeBytes) ? (
        <p className="caption notice" role="status">
          Queda poco espacio para tomas. Descarga las que quieras y borra el resto.
        </p>
      ) : null}
    </section>
  );
}
