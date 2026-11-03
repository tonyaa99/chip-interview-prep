import { useEffect, useState } from "react";
import { useUi, type ThemePref } from "./ui";

export type ResolvedTheme = "light" | "dark";

/** The theme actually shown: an explicit choice wins, "system" follows the OS. */
export function resolveTheme(pref: ThemePref, systemDark: boolean): ResolvedTheme {
  return pref === "system" ? (systemDark ? "dark" : "light") : pref;
}

/** What a single toggle button should switch to. */
export const nextTheme = (current: ResolvedTheme): ResolvedTheme => (current === "dark" ? "light" : "dark");

const DARK_QUERY = "(prefers-color-scheme: dark)";
const systemPrefersDark = (): boolean =>
  typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(DARK_QUERY).matches;

/**
 * Mirror the preference onto <html data-theme>. "system" removes the attribute so the
 * stylesheet's prefers-color-scheme rule decides (works before any script runs).
 */
export function applyTheme(pref: ThemePref): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (pref === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", pref);
}

applyTheme(useUi.getState().themePref);
useUi.subscribe((s) => applyTheme(s.themePref));

/** The resolved theme as React state (for libraries like React Flow that need to be told). */
export function useResolvedTheme(): ResolvedTheme {
  const pref = useUi((s) => s.themePref);
  const [systemDark, setSystemDark] = useState(systemPrefersDark);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(DARK_QUERY);
    const onChange = () => setSystemDark(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return resolveTheme(pref, systemDark);
}
