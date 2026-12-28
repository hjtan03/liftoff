import { beforeEach, describe, expect, it, vi } from "vitest";
import { CLIENT_ERROR_LIMITS } from "./api/contract";

/** The reporter counts per page load, so each test loads it afresh. */
let reporting: typeof import("./errorReporting");
let page: EventTarget & { location: { pathname: string; search: string } };

beforeEach(async () => {
  page = Object.assign(new EventTarget(), {
    location: { pathname: "/", search: "?launch=3" },
  });
  vi.stubGlobal("window", page);
  vi.stubGlobal("navigator", { userAgent: "iPhone" });
  vi.resetModules();
  reporting = await import("./errorReporting");
  return () => vi.unstubAllGlobals();
});

const server = () => vi.fn(async () => Response.json({ recorded: true }));
const bodies = (fetchImpl: ReturnType<typeof server>) =>
  (fetchImpl.mock.calls as unknown as [string, RequestInit][]).map(([, init]) =>
    JSON.parse(init.body as string),
  );

describe("reportError", () => {
  it("sends what went wrong, where, and in which browser and build", () => {
    const fetchImpl = server();
    const error = new TypeError("Load failed");
    error.stack = "at measure";
    reporting.reportError(error, fetchImpl);
    expect(bodies(fetchImpl)).toEqual([
      {
        message: "TypeError: Load failed",
        stack: "at measure",
        route: "/?launch=3",
        userAgent: "iPhone",
        appVersion: "local",
      },
    ]);
  });

  it("reports something thrown that isn't an Error", () => {
    const fetchImpl = server();
    reporting.reportError("just text", fetchImpl);
    reporting.reportError(undefined, fetchImpl);
    expect(bodies(fetchImpl).map((body) => body.message)).toEqual([
      "just text",
      "undefined",
    ]);
  });

  it("cuts long text to what the server keeps", () => {
    const fetchImpl = server();
    reporting.reportError("x".repeat(9999), fetchImpl);
    expect(bodies(fetchImpl)[0].message).toHaveLength(
      CLIENT_ERROR_LIMITS.message,
    );
  });

  it("sends the same error once, and at most five in all", () => {
    const fetchImpl = server();
    reporting.reportError("same", fetchImpl);
    reporting.reportError("same", fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    for (let index = 0; index < 20; index += 1)
      reporting.reportError(`error ${index}`, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(5);
  });

  it("leaves out the browser's harmless resize notice", () => {
    const fetchImpl = server();
    reporting.reportError(
      "ResizeObserver loop completed with undelivered notifications.",
      fetchImpl,
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("never throws, whatever is thrown or missing", () => {
    const offline = () => Promise.reject(new TypeError("offline"));
    const broken = () => {
      throw new Error("no fetch");
    };
    const unprintable = {
      toString: () => {
        throw new Error("no");
      },
    };
    expect(() => {
      reporting.reportError("a", offline);
      reporting.reportError("b", broken);
      reporting.reportError(unprintable, server());
    }).not.toThrow();
  });
});

describe("watchForErrors", () => {
  it("reports uncaught errors and unhandled rejections", () => {
    const fetchImpl = server();
    vi.stubGlobal("fetch", fetchImpl);
    reporting.watchForErrors();
    page.dispatchEvent(
      Object.assign(new Event("error"), { error: new Error("uncaught") }),
    );
    page.dispatchEvent(
      Object.assign(new Event("error"), { message: "Script error." }),
    );
    page.dispatchEvent(
      Object.assign(new Event("unhandledrejection"), { reason: "rejected" }),
    );
    expect(bodies(fetchImpl).map((body) => body.message)).toEqual([
      "Error: uncaught",
      "Script error.",
      "rejected",
    ]);
  });
});
