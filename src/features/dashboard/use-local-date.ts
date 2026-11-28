"use client";
import { useSyncExternalStore } from "react";

// The snapshot stays identical until the local day changes, including across DST.
function localDayStart() { return new Date().setHours(0, 0, 0, 0); }
function subscribe(notify: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  function schedule() {
    clearTimeout(timer);
    notify();
    const next = new Date();
    next.setHours(24, 0, 0, 0);
    timer = setTimeout(schedule, Math.max(1, next.getTime() - Date.now()));
  }
  schedule();
  window.addEventListener("focus", schedule);
  return () => { clearTimeout(timer); window.removeEventListener("focus", schedule); };
}
export function useLocalDate() {
  const timestamp = useSyncExternalStore<number | null>(subscribe, localDayStart, () => null);
  return timestamp === null ? null : new Date(timestamp);
}
