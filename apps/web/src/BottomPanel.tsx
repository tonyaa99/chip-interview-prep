import { useRef, useState } from "react";
import { Icon } from "./Icon";
import { StateDiagram } from "./StateDiagram";
import { TimingDiagram } from "./Timing";
import { BOTTOM_MIN, useUi } from "./ui";
import { Waveform } from "./Waveform";

const TABS = [
  { id: "events", label: "Waveform (events)" },
  { id: "timing", label: "Timing diagram (delays)" },
  { id: "states", label: "State diagram (FSM)" },
] as const;
type TabId = (typeof TABS)[number]["id"];

/** Never let the panel swallow the canvas: at most 70% of the window. */
const maxHeight = (): number => Math.round(window.innerHeight * 0.7);
const clampLive = (px: number): number => Math.min(maxHeight(), Math.max(BOTTOM_MIN, Math.round(px)));

/** Tabbed panel under the canvas. Drag the bar on top to resize it, or collapse it to just the tabs. */
export function BottomPanel() {
  const height = useUi((s) => s.bottomHeight);
  const collapsed = useUi((s) => s.bottomCollapsed);
  const setHeight = useUi((s) => s.setBottomHeight);
  const toggle = useUi((s) => s.toggleBottom);
  const [tab, setTab] = useState<TabId>("events");
  const [liveHeight, setLiveHeight] = useState<number | null>(null);
  const drag = useRef<{ startY: number; startH: number } | null>(null);

  const shown = liveHeight ?? clampLive(height);

  return (
    <div className={`bottom-panel${collapsed ? " collapsed" : ""}`} style={collapsed ? undefined : { height: shown }}>
      {!collapsed && (
        <div
          className="resizer"
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize bottom panel (drag, or use the up and down arrow keys)"
          aria-valuemin={BOTTOM_MIN}
          aria-valuemax={maxHeight()}
          aria-valuenow={shown}
          tabIndex={0}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { startY: e.clientY, startH: shown };
          }}
          onPointerMove={(e) => {
            if (drag.current) setLiveHeight(clampLive(drag.current.startH + (drag.current.startY - e.clientY)));
          }}
          onPointerUp={() => {
            if (liveHeight !== null) setHeight(liveHeight);
            drag.current = null;
            setLiveHeight(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowUp") setHeight(clampLive(shown + 24));
            else if (e.key === "ArrowDown") setHeight(clampLive(shown - 24));
            else return;
            e.preventDefault();
          }}
        />
      )}
      <div className="bottom-tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? "on" : ""}
            onClick={() => {
              setTab(t.id);
              if (collapsed) toggle();
            }}
          >
            {t.label}
          </button>
        ))}
        <button
          className="icon-btn panel-toggle"
          onClick={toggle}
          title={collapsed ? "Expand panel" : "Collapse panel"}
          aria-label={collapsed ? "Expand bottom panel" : "Collapse bottom panel"}
          aria-expanded={!collapsed}
        >
          <span className={collapsed ? "flip" : ""}>
            <Icon name="chevron" />
          </span>
        </button>
      </div>
      {!collapsed && (
        <div className="bottom-content">
          {tab === "events" ? <Waveform /> : tab === "timing" ? <TimingDiagram /> : <StateDiagram />}
        </div>
      )}
    </div>
  );
}
