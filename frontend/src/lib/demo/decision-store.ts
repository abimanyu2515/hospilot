// Reviewer decisions made in this browser.
//
// The API has no endpoint for recording decisions yet, so decisions are kept in
// localStorage and shown with a "saved in this browser only" notice. Replace this
// module with API calls once a decision endpoint exists.

import type { ReviewerDecision } from "./types";

const KEY = "clearclaim.demo.decisions.v1";
const EMPTY: ReviewerDecision[] = [];
const listeners = new Set<() => void>();

let cachedRaw: string | null = null;
let cachedValue: ReviewerDecision[] = EMPTY;
// Set when localStorage can't be written: decisions then live in memory only.
let memoryOnly = false;

function read(): ReviewerDecision[] {
  if (memoryOnly) return cachedValue;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return EMPTY; // Storage blocked (private mode, policy): behave as empty.
  }
  if (raw === cachedRaw) return cachedValue;
  cachedRaw = raw;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    cachedValue = Array.isArray(parsed) ? (parsed as ReviewerDecision[]) : EMPTY;
  } catch {
    cachedValue = EMPTY;
  }
  return cachedValue;
}

export const decisionStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    const onStorage = (event: StorageEvent) => {
      if (event.key === KEY) listener();
    };
    window.addEventListener("storage", onStorage); // other tabs
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  },
  getSnapshot: read,
  getServerSnapshot: () => EMPTY,
  add(decision: ReviewerDecision) {
    const next = [...read(), decision];
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Can't persist; keep it for this page view so the reviewer sees it.
      memoryOnly = true;
      cachedValue = next;
    }
    listeners.forEach((l) => l());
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
