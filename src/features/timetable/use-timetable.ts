"use client";

import { useSyncExternalStore } from "react";
import { applyTimetableCommand, decodeTimetable, type Course, type TimetableCommand } from "./model";
import type { StoragePort } from "../tasks/storage";

export const TIMETABLE_STORAGE_KEY = "ai-campus-os:timetable:v1";
interface TimetableSnapshot {
  phase: "loading" | "ready" | "blocked";
  courses: readonly Course[];
  raw: string | null;
  error: string | null;
}
const serverSnapshot: TimetableSnapshot = { phase: "loading", courses: [], raw: null, error: null };
const readError = "无法读取本地课表，请检查浏览器存储权限后重新读取。";
const staleError = "本地课表已更改，本次操作未保存。请核对最新课表并重新打开表单。";

export function createTimetableStore(getStorage: () => StoragePort, newId = (): string => crypto.randomUUID()) {
  let snapshot = serverSnapshot;
  const listeners = new Set<() => void>();
  function publish(next: TimetableSnapshot) {
    snapshot = next;
    listeners.forEach(listener => listener());
  }
  function load(raw: string | null, error: string | null = null) {
    try {
      const courses = decodeTimetable(raw);
      publish({ phase: "ready", courses, raw, error });
    } catch (cause) {
      publish({ ...snapshot, phase: "blocked", raw, error: cause instanceof Error ? cause.message : readError });
    }
  }
  function reload() {
    try {
      const raw = getStorage().getItem(TIMETABLE_STORAGE_KEY);
      if (snapshot.phase !== "ready" || snapshot.raw !== raw || snapshot.error) load(raw);
    } catch {
      publish({ ...snapshot, phase: "blocked", raw: null, error: readError });
    }
  }
  function execute(command: TimetableCommand, expectedRaw = snapshot.raw): boolean {
    if (snapshot.phase !== "ready") return false;
    let storage: StoragePort, actual: string | null;
    try {
      storage = getStorage();
      actual = storage.getItem(TIMETABLE_STORAGE_KEY);
    } catch {
      publish({ ...snapshot, phase: "blocked", raw: null, error: readError });
      return false;
    }
    // Guard both an open form's baseline and a change before its storage event.
    if (actual !== snapshot.raw || actual !== expectedRaw) {
      load(actual, staleError);
      return false;
    }
    let courses: Course[];
    try {
      courses = applyTimetableCommand(snapshot.courses, command, newId);
    } catch (cause) {
      publish({ ...snapshot, error: cause instanceof Error ? cause.message : "课程数据无效。" });
      return false;
    }
    const raw = JSON.stringify({ schemaVersion: 1, courses });
    try {
      storage.setItem(TIMETABLE_STORAGE_KEY, raw);
    } catch {
      publish({ ...snapshot, error: "课表保存失败，列表未改变。请检查浏览器存储权限或释放空间后重试。" });
      return false;
    }
    publish({ phase: "ready", courses, error: null, raw });
    return true;
  }
  return {
    getSnapshot: () => snapshot,
    getServerSnapshot: () => serverSnapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (listeners.size === 1) reload();
      return () => { listeners.delete(listener); };
    }, reload, execute,
  };
}

const store = createTimetableStore(() => window.localStorage);
function subscribe(listener: () => void) {
  const unsubscribe = store.subscribe(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === TIMETABLE_STORAGE_KEY || event.key === null) store.reload();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener("focus", store.reload);
  return () => {
    unsubscribe();
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("focus", store.reload);
  };
}
export function useTimetable() {
  const snapshot = useSyncExternalStore(subscribe, store.getSnapshot, store.getServerSnapshot);
  return { ...snapshot, reload: store.reload, execute: store.execute };
}
