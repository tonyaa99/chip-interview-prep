import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";

/** Centered pop-up: closes on Esc, the X button, or a click on the dimmed backdrop. */
export function Modal({
  kicker,
  title,
  onClose,
  children,
  width,
}: {
  kicker?: string;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Max width in px (default 760). */
  width?: number;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Runs once per open: focus the close button and listen for Esc.
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={kicker ? `${title}: ${kicker.toLowerCase()}` : title} style={width ? { width: `min(${width}px, 100%)` } : undefined}>
        <header className="modal-head">
          <div>
            {kicker && <div className="modal-kicker">{kicker}</div>}
            <h2 className="modal-title">{title}</h2>
          </div>
          <button ref={closeRef} className="modal-close" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
