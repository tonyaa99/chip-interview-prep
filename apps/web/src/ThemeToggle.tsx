import { Icon } from "./Icon";
import { nextTheme, useResolvedTheme } from "./theme";
import { useUi } from "./ui";

/**
 * One button that flips between light and dark. It shows the theme you will switch to.
 * Until it is clicked the app follows the OS setting; after that your choice is remembered.
 */
export function ThemeToggle() {
  const current = useResolvedTheme();
  const setThemePref = useUi((s) => s.setThemePref);
  const target = nextTheme(current);
  const label = target === "dark" ? "Switch to dark theme" : "Switch to light theme";
  return (
    <button className="icon-btn" title={label} aria-label={label} onClick={() => setThemePref(target)}>
      <Icon name={target === "dark" ? "moon" : "sun"} />
    </button>
  );
}
