// Flag resolutions made in this browser.
//
// The API has no endpoint for recording flag resolutions yet, so they are kept
// in localStorage and shown with a "saved in this browser only" notice. Replace
// this module with API calls once a flag resolution endpoint exists.

import type { FlagResolution } from "./types";

const KEY = "clearclaim.demo.flag-resolutions.v1";
const EMPTY: FlagResolution[] = [];
const listeners = new Set<() => void>();

let cachedRaw: string | null = null;
let cachedValue: FlagResolution[] = EMPTY;
let memoryOnly = false;

function read(): FlagResolution[] {
  if (memoryOnly) return cachedValue;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return EMPTY;
  }
  if (raw === cachedRaw) return cachedValue;
  cachedRaw = raw;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    cachedValue = Array.isArray(parsed) ? (parsed as FlagResolution[]) : EMPTY;
  } catch {
    cachedValue = EMPTY;
  }
  return cachedValue;
}

export const flagResolutionStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    const onStorage = (event: StorageEvent) => {
      if (event.key === KEY) listener();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  },
  getSnapshot: read,
  getServerSnapshot: () => EMPTY,
  add(resolution: FlagResolution) {
    const next = [...read(), resolution];
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      memoryOnly = true;
      cachedValue = next;
    }
    listeners.forEach((l) => l());
  },
  remove(flagId: string, claimNumber: string) {
    const current = read();
    const next = current.filter((r) => !(r.id === flagId && r.claimNumber === claimNumber));
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      memoryOnly = true;
      cachedValue = next;
    }
    cachedRaw = null;
    listeners.forEach((l) => l());
  },
  forClaim(claimNumber: string): FlagResolution[] {
    return read().filter((r) => r.claimNumber === claimNumber);
  },
  clear() {
    try {
      window.localStorage.removeItem(KEY);
    } catch {
      // ignore
    }
    cachedRaw = null;
    cachedValue = EMPTY;
    memoryOnly = false;
    listeners.forEach((l) => l());
  },
};
