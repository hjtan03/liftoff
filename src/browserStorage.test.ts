import { afterEach, describe, expect, it, vi } from "vitest";
import { pageStorage, readStorage, writeStorage } from "./browserStorage";

const refuse = () => {
  throw new DOMException("The operation is insecure.", "SecurityError");
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("browser storage", () => {
  it("reads back what was written, and null for what wasn't", () => {
    const saved = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
    });
    writeStorage("liftoff.run", "saved");
    expect(readStorage("liftoff.run")).toBe("saved");
    expect(readStorage("liftoff.history")).toBeNull();
  });
  it("reads nothing where even asking for storage is refused", () => {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get: refuse,
    });
    try {
      expect(pageStorage()).toBeNull();
      expect(readStorage("liftoff.run")).toBeNull();
      expect(() => writeStorage("liftoff.run", "x")).not.toThrow();
    } finally {
      Reflect.deleteProperty(globalThis, "localStorage");
    }
  });
  it("skips a write that is refused, as when the quota is full", () => {
    vi.stubGlobal("localStorage", { getItem: refuse, setItem: refuse });
    expect(() => writeStorage("liftoff.run", "x")).not.toThrow();
    expect(readStorage("liftoff.run")).toBeNull();
  });
});
