import { describe, expect, it } from "vitest";
import { applyTheme, nextTheme, resolveTheme } from "./theme";
import { DEFAULT_PREFS, parsePrefs, useUi } from "./ui";

describe("resolveTheme", () => {
  it("follows the system only when the preference is 'system'", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });

  it("an explicit choice wins over the system setting", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });
});

describe("nextTheme", () => {
  it("a single toggle flips between light and dark", () => {
    expect(nextTheme("light")).toBe("dark");
    expect(nextTheme("dark")).toBe("light");
  });
});

describe("parsePrefs", () => {
  it("defaults to following the system", () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(DEFAULT_PREFS.themePref).toBe("system");
  });

  it("reads a saved choice", () => {
    expect(parsePrefs('{"themePref":"dark"}').themePref).toBe("dark");
    expect(parsePrefs('{"themePref":"light"}').themePref).toBe("light");
  });

  it("ignores corrupt or unknown data instead of throwing", () => {
    expect(parsePrefs("not json")).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('{"themePref":"purple"}')).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('{"themePref":42}')).toEqual(DEFAULT_PREFS);
    expect(parsePrefs("null")).toEqual(DEFAULT_PREFS);
    expect(parsePrefs("[]")).toEqual(DEFAULT_PREFS);
  });
});

describe("theme preference store", () => {
  it("updates the preference", () => {
    useUi.getState().setThemePref("dark");
    expect(useUi.getState().themePref).toBe("dark");
    useUi.getState().setThemePref("system");
    expect(useUi.getState().themePref).toBe("system");
  });

  it("applyTheme is a no-op without a document (node test environment)", () => {
    expect(() => applyTheme("dark")).not.toThrow();
  });
});
