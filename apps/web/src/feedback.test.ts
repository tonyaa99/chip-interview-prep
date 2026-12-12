import { describe, expect, it, vi } from "vitest";
import indexHtml from "../index.html?raw";
import {
  encodeFeedback,
  FEEDBACK_FIELDS,
  FORM_NAME,
  sendFeedback,
  shortBrowser,
  validateFeedback,
  whereLabel,
  type Feedback,
} from "./feedback";

const good: Feedback = { name: "", rating: 4, kind: "idea", message: "Add a JK flip-flop please", email: "", where: "Sandbox", browser: "Chrome 140 on Windows" };

describe("validateFeedback", () => {
  it("accepts a filled-in form; rating and email are optional", () => {
    expect(validateFeedback(good)).toEqual([]);
    expect(validateFeedback({ ...good, rating: 0 })).toEqual([]);
    expect(validateFeedback({ ...good, email: "me@example.com" })).toEqual([]);
    expect(validateFeedback({ ...good, name: "Sam", email: "sam@example.com" })).toEqual([]);
  });

  it("needs a message of a few characters", () => {
    expect(validateFeedback({ ...good, message: "" })).toEqual(["Please write a message."]);
    expect(validateFeedback({ ...good, message: "  ok " })).toEqual(["Please write a message."]);
  });

  it("rejects an email that cannot be one, and caps the message length", () => {
    expect(validateFeedback({ ...good, email: "not-an-email" })).toEqual(["That email address does not look right."]);
    expect(validateFeedback({ ...good, name: "n".repeat(101) })).toEqual(["Please keep the name under 100 characters."]);
    expect(validateFeedback({ ...good, message: "x".repeat(5001) })).toEqual(["Please keep the message under 5000 characters."]);
  });
});

describe("encodeFeedback", () => {
  it("is a form body Netlify understands: form-name plus every field, URL-encoded", () => {
    const body = new URLSearchParams(encodeFeedback({ ...good, name: "  Sam Lee ", kind: "question", message: "a & b = c" }));
    expect(body.get("name")).toBe("Sam Lee");
    expect(body.get("form-name")).toBe(FORM_NAME);
    expect(body.get("message")).toBe("a & b = c");
    expect(body.get("rating")).toBe("4");
    expect(body.get("kind")).toBe("Question");
    expect(body.get("bot-field")).toBe("");
    for (const f of FEEDBACK_FIELDS) expect(body.has(f)).toBe(true);
  });

  it("sends no rating as 'not given' rather than 0 stars", () => {
    expect(new URLSearchParams(encodeFeedback({ ...good, rating: 0 })).get("rating")).toBe("not given");
  });
});

describe("index.html carries the form Netlify detects at deploy time", () => {
  it("has a hidden netlify form with exactly the fields the app sends", () => {
    const form = indexHtml.match(/<form[^>]*name="feedback"[^>]*>([\s\S]*?)<\/form>/);
    expect(form).not.toBeNull();
    expect(form![0]).toContain("data-netlify=\"true\"");
    expect(form![0]).toContain("netlify-honeypot=\"bot-field\"");
    const names = [...form![1]!.matchAll(/name="([^"]+)"/g)].map((m) => m[1]).sort();
    expect(names).toEqual([...FEEDBACK_FIELDS].sort());
  });
});

describe("sendFeedback", () => {
  it("posts the encoded form to the site root", async () => {
    const fetchFn = vi.fn(async () => new Response("", { status: 200 }));
    await sendFeedback(good, fetchFn);
    expect(fetchFn).toHaveBeenCalledOnce();
    const [url, init] = fetchFn.mock.calls[0]! as unknown as [string, RequestInit];
    expect(url).toBe("/");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/x-www-form-urlencoded");
    expect(new URLSearchParams(init.body as string).get("form-name")).toBe("feedback");
  });

  it("turns a server error or a dropped connection into a readable message", async () => {
    await expect(sendFeedback(good, async () => new Response("", { status: 404 }))).rejects.toThrow(/could not be sent \(404\)/);
    await expect(
      sendFeedback(good, async () => {
        throw new TypeError("Failed to fetch");
      }),
    ).rejects.toThrow(/check your internet connection/);
  });
});

describe("context attached to feedback", () => {
  it("names where the person was", () => {
    expect(whereLabel({ mode: "sandbox", challengeTitle: null, interviewTitle: null })).toBe("Sandbox");
    expect(whereLabel({ mode: "challenge", challengeTitle: "Half adder", interviewTitle: null })).toBe("Challenges: Half adder");
    expect(whereLabel({ mode: "interview", challengeTitle: null, interviewTitle: "Close timing" })).toBe("Interview: Close timing");
    expect(whereLabel({ mode: "interview", challengeTitle: null, interviewTitle: null })).toBe("Interview: picking an interview");
  });

  it("shortens a user-agent string to browser and system", () => {
    const chromeWin = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
    const edge = chromeWin + " Edg/140.0.0.0";
    const firefoxMac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14.5; rv:130.0) Gecko/20100101 Firefox/130.0";
    const safariIphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
    expect(shortBrowser(chromeWin)).toBe("Chrome 140 on Windows");
    expect(shortBrowser(edge)).toBe("Edge 140 on Windows");
    expect(shortBrowser(firefoxMac)).toBe("Firefox 130 on macOS");
    expect(shortBrowser(safariIphone)).toBe("Safari 18 on iOS");
    expect(shortBrowser("")).toBe("unknown browser");
  });
});
