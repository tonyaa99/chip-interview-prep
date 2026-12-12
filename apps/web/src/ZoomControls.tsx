import { Icon } from "./Icon";
import { ZOOM_DEFAULT, ZOOM_MAX, ZOOM_MIN, zoomIn, zoomOut, zoomPercent } from "./zoom";

/** Zoom out, the current percentage (click to reset to 100%), zoom in. */
export function ZoomControls({ value, onChange, label }: { value: number; onChange: (z: number) => void; label: string }) {
  return (
    <div className="zoomctl" role="group" aria-label={`${label} zoom`}>
      <button
        className="icon-btn"
        title="Zoom out"
        aria-label={`Zoom out ${label}`}
        disabled={value <= ZOOM_MIN + 1e-9}
        onClick={() => onChange(zoomOut(value))}
      >
        <Icon name="minus" size={14} />
      </button>
      <button
        className="zoom-value"
        title="Reset zoom to 100%"
        aria-label={`Reset ${label} zoom, currently ${zoomPercent(value)}`}
        onClick={() => onChange(ZOOM_DEFAULT)}
      >
        {zoomPercent(value)}
      </button>
      <button
        className="icon-btn"
        title="Zoom in"
        aria-label={`Zoom in ${label}`}
        disabled={value >= ZOOM_MAX - 1e-9}
        onClick={() => onChange(zoomIn(value))}
      >
        <Icon name="plus" size={14} />
      </button>
    </div>
  );
}
