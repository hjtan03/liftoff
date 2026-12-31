import { afterEach, describe, expect, it, vi } from "vitest";
import {
  pageStorage,
  readStorage,
  removeStorage,
  writeStorage,
} from "./browserStorage";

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
    writeStorage("liftoff.2027.run", "saved");
    expect(readStorage("liftoff.2027.run")).toBe("saved");
    expect(readStorage("liftoff.2027.history")).toBeNull();
  });
  it("reads nothing where even asking for storage is refused", () => {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get: refuse,
    });
    try {
      expect(pageStorage()).toBeNull();
      expect(readStorage("liftoff.2027.run")).toBeNull();
      expect(() => writeStorage("liftoff.2027.run", "x")).not.toThrow();
      expect(() => removeStorage(() => true)).not.toThrow();
    } finally {
      Reflect.deleteProperty(globalThis, "localStorage");
    }
  });
  it("skips a write that is refused, as when the quota is full", () => {
    vi.stubGlobal("localStorage", { getItem: refuse, setItem: refuse });
    expect(() => writeStorage("liftoff.2027.run", "x")).not.toThrow();
    expect(readStorage("liftoff.2027.run")).toBeNull();
  });
  it("removes every key that matches, and nothing else", () => {
    const saved = new Map(["a1", "a2", "b", "a3"].map((key) => [key, "x"]));
    vi.stubGlobal("localStorage", {
      get length() {
        return saved.size;
      },
      key: (index: number) => [...saved.keys()][index] ?? null,
      removeItem: (key: string) => void saved.delete(key),
    });
    removeStorage((key) => key.startsWith("a"));
    expect([...saved.keys()]).toEqual(["b"]);
  });
  it.each([
    ["listing", { length: 1, key: refuse, removeItem: refuse }],
    ["removing", { length: 1, key: () => "a", removeItem: refuse }],
  ])("skips a removal where %s is refused", (_, storage) => {
    vi.stubGlobal("localStorage", storage);
    expect(() => removeStorage(() => true)).not.toThrow();
  });
});
