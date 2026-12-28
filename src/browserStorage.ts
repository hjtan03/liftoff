/**
 * localStorage that never throws: private windows, blocked site data and
 * full quotas all read as "nothing saved" and silently skip the write.
 * Tests pass their own Storage; the game uses the page's.
 */

/** The page's localStorage; null where even asking for it throws, as with site data blocked. */
export function pageStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** What is saved under key; null when nothing is, or it can't be read. */
export function readStorage(
  key: string,
  storage: Storage | null = pageStorage(),
): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** Saves value under key if the browser allows it. */
export function writeStorage(
  key: string,
  value: string,
  storage: Storage | null = pageStorage(),
): void {
  try {
    storage?.setItem(key, value);
  } catch {
    // Storage unavailable: the game still plays, it just won't remember.
  }
}
