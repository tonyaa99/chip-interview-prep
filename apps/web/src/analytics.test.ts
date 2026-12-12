import { afterEach, describe, expect, it, vi } from "vitest";
import { challenges, grade } from "@chip/challenges";
import { challengeCheckEvent, scoreBand, track } from "./analytics";
import { deserialize, toCircuit } from "./store";
import indexHtml from "../index.html?raw";

const g = globalThis as unknown as { window?: { umami?: { track: (...a: unknown[]) => void } } };

afterEach(() => {
  delete g.window;
});

describe("track", () => {
  it("sends the event name and its details to Umami, leaving out empty details", () => {
    const fn = vi.fn();
    g.window = { umami: { track: fn } };
    track("challenge-check", { level: "half-adder", result: "failed", failed: "function" });
    track("challenge-check", { level: "half-adder", result: "passed", rating: "optimal" });
    expect(fn.mock.calls).toEqual([
      ["challenge-check", { level: "half-adder", result: "failed", failed: "function" }],
      ["challenge-check", { level: "half-adder", result: "passed", rating: "optimal" }],
    ]);
  });

  it("does nothing without the tracker (local dev, blocked, tests)", () => {
    expect(() => track("file-open", {})).not.toThrow();
    g.window = {};
    expect(() => track("file-open", {})).not.toThrow();
  });

  it("never lets a tracker error break the app", () => {
    g.window = {
      umami: {
        track: () => {
          throw new Error("blocked");
        },
      },
    };
    expect(() => track("section-open", { section: "sandbox" })).not.toThrow();
  });
});

describe("scoreBand", () => {
  it("rounds a score into a 20-point range", () => {
    expect(scoreBand(0)).toBe("0-19");
    expect(scoreBand(19.4)).toBe("0-19");
    expect(scoreBand(60)).toBe("60-79");
    expect(scoreBand(99)).toBe("80-99");
    expect(scoreBand(100)).toBe("100");
    expect(scoreBand(140)).toBe("100");
    expect(scoreBand(-5)).toBe("0-19");
  });
});

describe("challengeCheckEvent", () => {
  it("an unsolved start circuit reports the level and the first failing check", () => {
    const ch = challenges[0]!;
    const start = deserialize(ch.start);
    const r = grade(ch, toCircuit(start.nodes, start.edges));
    expect(r.passed).toBe(false);
    const ev = challengeCheckEvent(ch.id, r);
    expect(ev).toEqual({ level: ch.id, result: "failed", failed: r.checks.find((c) => !c.ok)!.id });
  });

  it("a pass reports its rating and nothing else", () => {
    const r = { passed: true, checks: [], gateCount: 3, depth: 2, rating: "optimal" as const };
    expect(challengeCheckEvent("half-adder", r)).toEqual({ level: "half-adder", result: "passed", rating: "optimal" });
  });
});

describe("the Umami tracker in index.html", () => {
  it("loads Umami for this site and counts only on the live domain, never local dev", () => {
    const tag = indexHtml.match(/<script[^>]*cloud\.umami\.is[^>]*>/)?.[0];
    expect(tag).toBeDefined();
    expect(tag).toContain('data-website-id="7367c956-46c1-49a6-9c90-25555a778380"');
    expect(tag).toContain('data-domains="digital-systems-simulator.netlify.app"');
  });
});
