/**
 * One string kept on this device under one key, the new one over the old. When the browser will not
 * keep it (storage blocked, missing or full) it is held in memory for this page session. Never throws.
 */
export function keptValue(key: string) {
  // Only a value that could not be saved: it is newer than anything saved, so it is read first.
  let unsaved: string | null = null;

  function read(storage: Pick<Storage, "getItem"> | null): string | null {
    if (unsaved) return unsaved;
    try {
      return storage?.getItem(key) || null;
    } catch {
      return null;
    }
  }

  return {
    read,
    write(storage: Pick<Storage, "setItem"> | null, value: string): void {
      if (storage) {
        try {
          storage.setItem(key, value);
          unsaved = null;
          return;
        } catch {
          // Blocked or full: keep it in memory below.
        }
      }
      unsaved = value;
    },
    /** Forgets the value only when it is this one, so that another value is never lost. */
    forget(storage: Pick<Storage, "getItem" | "removeItem"> | null, value: string): void {
      if (read(storage) !== value) return;
      unsaved = null;
      try {
        // A value that was never saved can have another one under the key: that one stays.
        if (storage?.getItem(key) === value) storage.removeItem(key);
      } catch {
        // Blocked: what cannot be removed cannot be read either.
      }
    },
    /** Forgets what is held only for this page session. For tests; the app never calls it. */
    forgetSession(): void {
      unsaved = null;
    },
  };
}
