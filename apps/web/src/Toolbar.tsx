import { Panel, useReactFlow } from "@xyflow/react";
import { track } from "./analytics";
import { useEffect, useRef, useState } from "react";
import { EXAMPLES } from "./examples";
import { downloadJson } from "./files";
import { Icon, type IconName } from "./Icon";
import { deserialize, serialize, useStore } from "./store";
import { ThemeToggle } from "./ThemeToggle";
import { notify } from "./notifications";
import { useUi } from "./ui";

function IconButton({
  icon,
  label,
  onClick,
  disabled,
  pressed,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
}) {
  return (
    <button className="icon-btn" title={label} aria-label={label} onClick={onClick} disabled={disabled} aria-pressed={pressed}>
      <Icon name={icon} />
    </button>
  );
}

/** Dropdown list of circuits to load. Closes on outside click or Escape. */
function ExamplesMenu({ onPick }: { onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="menu" ref={ref}>
      <button
        className="icon-btn with-label"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        title="Load an example circuit"
      >
        <Icon name="list" />
        <span>Examples</span>
        <Icon name="chevron" size={12} />
      </button>
      {open && (
        <div className="menu-list" role="menu">
          {EXAMPLES.map((ex) => (
            <button
              key={ex.id}
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onPick(ex.id);
              }}
            >
              {ex.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Canvas controls: history, view, files, examples (top left) and theme/help (top right). */
export function Toolbar() {
  const rf = useReactFlow();
  const past = useStore((s) => s.past.length);
  const future = useStore((s) => s.future.length);
  const mode = useStore((s) => s.mode);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const load = useStore((s) => s.load);
  const clear = useStore((s) => s.clear);
  const sidebarCollapsed = useUi((s) => s.sidebarCollapsed);
  const toggleSidebar = useUi((s) => s.toggleSidebar);
  const setHelpOpen = useUi((s) => s.setHelpOpen);
  const setFeedbackOpen = useUi((s) => s.setFeedbackOpen);
  const fileRef = useRef<HTMLInputElement>(null);
  const sandbox = mode === "sandbox";

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const snap = deserialize(JSON.parse(await file.text()));
      load(snap.nodes, snap.edges);
      track("file-open", {});
      notify.success(`Opened ${file.name}`);
    } catch (err) {
      notify.error(err instanceof Error ? `Could not open that file: ${err.message}` : "Could not read that file.");
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <>
      <Panel position="top-left" className="toolbar">
        <div className="tool-group">
          <IconButton
            icon="panel"
            label={sidebarCollapsed ? "Show sidebar" : "Hide sidebar"}
            onClick={toggleSidebar}
            pressed={!sidebarCollapsed}
          />
        </div>
        <div className="tool-group">
          <IconButton icon="undo" label="Undo (Ctrl+Z)" onClick={undo} disabled={past === 0} />
          <IconButton icon="redo" label="Redo (Ctrl+Y)" onClick={redo} disabled={future === 0} />
        </div>
        <div className="tool-group">
          <IconButton icon="minus" label="Zoom out" onClick={() => rf.zoomOut({ duration: 150 })} />
          <IconButton icon="plus" label="Zoom in" onClick={() => rf.zoomIn({ duration: 150 })} />
          <IconButton
            icon="fit"
            label="Fit circuit to view"
            onClick={() => rf.fitView({ padding: 0.25, duration: 200, maxZoom: 1.1 })}
          />
        </div>
        <div className="tool-group">
          <IconButton
            icon="save"
            label="Save circuit as a file"
            onClick={() => {
              const s = useStore.getState();
              downloadJson("circuit.json", serialize(s.nodes, s.edges));
              track("file-save", { mode: s.mode });
              notify.success("Saved circuit.json");
            }}
          />
          {sandbox && <IconButton icon="open" label="Open a circuit file" onClick={() => fileRef.current?.click()} />}
          {sandbox && (
            <ExamplesMenu
              onPick={(id) => {
                const ex = EXAMPLES.find((e) => e.id === id);
                if (ex) {
                  track("example-load", { example: ex.id });
                  const { nodes, edges } = ex.build();
                  load(nodes, edges);
                }
              }}
            />
          )}
          {sandbox && <IconButton icon="trash" label="Clear the canvas" onClick={clear} />}
        </div>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      </Panel>

      <Panel position="top-right" className="toolbar">
        <div className="tool-group">
          <button className="icon-btn with-label" onClick={() => setFeedbackOpen(true)} title="Send feedback: a problem, an idea, or what you think">
            <Icon name="chat" />
            <span>Feedback</span>
          </button>
        </div>
        <div className="tool-group">
          <ThemeToggle />
        </div>
        <div className="tool-group">
          <IconButton icon="help" label="Keyboard shortcuts (?)" onClick={() => setHelpOpen(true)} />
        </div>
      </Panel>
    </>
  );
}
