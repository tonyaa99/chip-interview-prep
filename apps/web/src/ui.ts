import { create } from "zustand";
import { clampZoom, ZOOM_DEFAULT } from "./zoom";

/** User interface preferences, remembered in localStorage. Circuit data lives in store.ts, not here. */
export type ThemePref = "system" | "light" | "dark";

export interface Prefs {
  /** "system" follows the OS setting. */
  themePref: ThemePref;
  sidebarCollapsed: boolean;
  /** Open/closed state of each collapsible sidebar section, by id. Missing = the section's own default. */
  sections: Record<string, boolean>;
  /** Height of the bottom panel in px. */
  bottomHeight: number;
  bottomCollapsed: boolean;
  /** The first-run welcome card has been dismissed. */
  seenWelcome: boolean;
  /** Text/layout zoom of the interview conversation panel (1 = normal). */
  panelZoom: number;
  /** Zoom of the waveform and timing-diagram viewers (1 = normal). */
  waveZoom: number;
}

export const PREFS_KEY = "chip-ui-v1";
export const BOTTOM_MIN = 120;
export const BOTTOM_MAX = 900;
export const BOTTOM_DEFAULT = 300;

export const DEFAULT_PREFS: Prefs = {
  themePref: "system",
  sidebarCollapsed: false,
  sections: {},
  bottomHeight: BOTTOM_DEFAULT,
  bottomCollapsed: false,
  seenWelcome: false,
  panelZoom: ZOOM_DEFAULT,
  waveZoom: ZOOM_DEFAULT,
};

export const clampBottom = (px: number): number => Math.min(BOTTOM_MAX, Math.max(BOTTOM_MIN, Math.round(px)));

const isThemePref = (v: unknown): v is ThemePref => v === "system" || v === "light" || v === "dark";

/** Read saved preferences from untrusted text. Anything missing or invalid falls back to the default. */
export function parsePrefs(raw: string | null): Prefs {
  const out: Prefs = { ...DEFAULT_PREFS, sections: {} };
  if (!raw) return out;
  let j: Record<string, unknown> | null;
  try {
    j = JSON.parse(raw) as Record<string, unknown> | null;
  } catch {
    return out;
  }
  if (!j || typeof j !== "object" || Array.isArray(j)) return out;

  if (isThemePref(j.themePref)) out.themePref = j.themePref;
  if (typeof j.sidebarCollapsed === "boolean") out.sidebarCollapsed = j.sidebarCollapsed;
  if (typeof j.bottomCollapsed === "boolean") out.bottomCollapsed = j.bottomCollapsed;
  if (typeof j.seenWelcome === "boolean") out.seenWelcome = j.seenWelcome;
  if (typeof j.bottomHeight === "number" && Number.isFinite(j.bottomHeight)) out.bottomHeight = clampBottom(j.bottomHeight);
  if (typeof j.panelZoom === "number" && Number.isFinite(j.panelZoom)) out.panelZoom = clampZoom(j.panelZoom);
  if (typeof j.waveZoom === "number" && Number.isFinite(j.waveZoom)) out.waveZoom = clampZoom(j.waveZoom);
  if (j.sections && typeof j.sections === "object" && !Array.isArray(j.sections)) {
    for (const [k, v] of Object.entries(j.sections)) if (typeof v === "boolean") out.sections[k] = v;
  }
  return out;
}

function load(): Prefs {
  try {
    return parsePrefs(localStorage.getItem(PREFS_KEY));
  } catch {
    return parsePrefs(null); // storage unavailable (private window, tests)
  }
}

interface UiState extends Prefs {
  /** Transient (not saved): the keyboard-shortcut help is open. */
  helpOpen: boolean;
  /** Transient (not saved): the feedback form is open. */
  feedbackOpen: boolean;
  setThemePref: (p: ThemePref) => void;
  toggleSidebar: () => void;
  setSection: (id: string, open: boolean) => void;
  setBottomHeight: (px: number) => void;
  toggleBottom: () => void;
  dismissWelcome: () => void;
  setHelpOpen: (open: boolean) => void;
  setFeedbackOpen: (open: boolean) => void;
  setPanelZoom: (z: number) => void;
  setWaveZoom: (z: number) => void;
}

export const useUi = create<UiState>((set) => ({
  ...load(),
  helpOpen: false,
  feedbackOpen: false,
  setThemePref: (themePref) => set({ themePref }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setSection: (id, open) => set((s) => ({ sections: { ...s.sections, [id]: open } })),
  setBottomHeight: (px) => set({ bottomHeight: clampBottom(px) }),
  toggleBottom: () => set((s) => ({ bottomCollapsed: !s.bottomCollapsed })),
  dismissWelcome: () => set({ seenWelcome: true }),
  setHelpOpen: (helpOpen) => set({ helpOpen }),
  setFeedbackOpen: (feedbackOpen) => set({ feedbackOpen }),
  setPanelZoom: (z) => set({ panelZoom: clampZoom(z) }),
  setWaveZoom: (z) => set({ waveZoom: clampZoom(z) }),
}));

const pick = (s: Prefs): Prefs => ({
  themePref: s.themePref,
  sidebarCollapsed: s.sidebarCollapsed,
  sections: s.sections,
  bottomHeight: s.bottomHeight,
  bottomCollapsed: s.bottomCollapsed,
  seenWelcome: s.seenWelcome,
  panelZoom: s.panelZoom,
  waveZoom: s.waveZoom,
});

// Persist only the preference fields whenever they change.
useUi.subscribe((s) => {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(pick(s)));
  } catch {
    /* storage unavailable: preferences last for this session only */
  }
});
