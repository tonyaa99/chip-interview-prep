import { create } from "zustand";

export type ToastKind = "info" | "success" | "error";

export interface Toast {
  id: number;
  kind: ToastKind;
  text: string;
}

interface ToastState {
  toasts: Toast[];
  push: (kind: ToastKind, text: string, ms?: number) => number;
  dismiss: (id: number) => void;
}

let nextToastId = 1;

/** Short-lived messages (file errors, "Saved", "Solved!"). Each disappears on its own after `ms`. */
export const useToasts = create<ToastState>((set, get) => ({
  toasts: [],
  push: (kind, text, ms = 4000) => {
    const id = nextToastId++;
    // Keep the stack short: drop the oldest beyond four.
    set((s) => ({ toasts: [...s.toasts, { id, kind, text }].slice(-4) }));
    if (ms > 0) setTimeout(() => get().dismiss(id), ms);
    return id;
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

/** Convenience helpers usable from anywhere (no hook needed). */
export const notify = {
  info: (text: string) => useToasts.getState().push("info", text),
  success: (text: string) => useToasts.getState().push("success", text),
  error: (text: string) => useToasts.getState().push("error", text, 6000),
};
