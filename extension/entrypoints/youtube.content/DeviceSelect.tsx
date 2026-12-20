import { useId } from "react";
import { RefreshCw } from "lucide-react";
import { deviceLabel, type AudioDevice } from "@/lib/devices";

type DeviceSelectProps = {
  label: string;
  devices: AudioDevice[];
  selectedId: string | null;
  disabled?: boolean;
  notice: string | null;
  help?: string;
  onSelect: (device: AudioDevice) => void;
  onRefresh: () => void;
};

/** Selector de entrada o salida de audio, con «Actualizar» y avisos. */
export function DeviceSelect({
  label,
  devices,
  selectedId,
  disabled = false,
  notice,
  help,
  onSelect,
  onRefresh,
}: DeviceSelectProps) {
  const id = useId();
  const helpId = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="row">
        <select
          id={id}
          value={selectedId ?? ""}
          aria-describedby={help ? helpId : undefined}
          onChange={(event) => {
            const device = devices.find((d) => d.deviceId === event.target.value);
            if (device) onSelect(device);
          }}
          disabled={disabled || devices.length === 0}
        >
          {devices.length === 0 ? <option value="">Sin dispositivos</option> : null}
          {devices.map((device) => (
            <option key={device.deviceId} value={device.deviceId}>
              {deviceLabel(device)}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="icon-button"
          aria-label={`Actualizar lista: ${label.toLowerCase()}`}
          onClick={onRefresh}
          disabled={disabled}
        >
          <RefreshCw aria-hidden size={18} strokeWidth={1.75} />
        </button>
      </div>
      {help ? (
        <p id={helpId} className="caption">
          {help}
        </p>
      ) : null}
      {notice ? <p className="caption">{notice}</p> : null}
    </div>
  );
}
