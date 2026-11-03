import { useEffect } from "react";
import { notify } from "./notifications";
import { useStore } from "./store";
import { useUi } from "./ui";

/** Shown in the help dialog. Keep in sync with useShortcuts below. */
export const SHORTCUTS: { keys: string; action: string }[] = [
  { keys: "Ctrl + Z", action: "Undo" },
  { keys: "Ctrl + Y  or  Ctrl + Shift + Z", action: "Redo" },
  { keys: "Ctrl + C  /  Ctrl + V", action: "Copy / paste the selected parts and the wires between them" },
  { keys: "Ctrl + D", action: "Duplicate the selection" },
  { keys: "Ctrl + A", action: "Select everything" },
  { keys: "Delete  or  Backspace", action: "Delete the selection" },
  { keys: "Shift + drag", action: "Draw a box to select several parts" },
  { keys: "Ctrl + click", action: "Add or remove a part from the selection" },
  { keys: "Drag from the palette", action: "Place a part exactly where you drop it" },
  { keys: "Click a switch (or Enter)", action: "Toggle an input or clock" },
  { keys: "?", action: "Show this help" },
];

/** True when the key event came from somewhere the user is typing. */
export function isTyping(target: EventTarget | null): boolean {
  const t = target as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable === true);
}

/** Global keyboard shortcuts for the editor. Mount once. Ctrl and Cmd both work. */
export function useShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      const s = useStore.getState();

      if (e.key === "?" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        useUi.getState().setHelpOpen(true);
        return;
      }
      if (!(e.ctrlKey || e.metaKey)) return;

      const k = e.key.toLowerCase();
      if (k === "z") {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
      } else if (k === "y") {
        e.preventDefault();
        s.redo();
      } else if (k === "c") {
        // Leave normal text copying alone when the user has highlighted page text.
        if (window.getSelection()?.toString()) return;
        if (s.copySelection() > 0) e.preventDefault();
      } else if (k === "v") {
        if (!s.clipboard) return;
        e.preventDefault();
        if (s.paste() === 0) notify.error("Those parts can't be added in this level.");
      } else if (k === "d") {
        e.preventDefault(); // otherwise the browser bookmarks the page
        if (s.duplicateSelection() === 0) notify.info("Select something to duplicate first.");
      } else if (k === "a") {
        e.preventDefault();
        s.selectAll();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
