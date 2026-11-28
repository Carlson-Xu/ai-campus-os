import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { applyTimetableCommand, decodeTimetable, type CourseInput } from "../../src/features/timetable/model";
import { createTimetableStore, TIMETABLE_STORAGE_KEY, useTimetable } from "../../src/features/timetable/use-timetable";

const input: CourseInput = { name: "数学", weekday: 1, startTime: "08:00", endTime: "09:00", location: "", teacher: "" };
const course = { ...input, id: "a" };
const encode = (courses: unknown[], schemaVersion = 1) => JSON.stringify({ schemaVersion, courses });
const add = (changes: Partial<CourseInput>) => applyTimetableCommand([course], { type: "add", input: { ...input, ...changes } }, () => "b");

function fixture(initial: string | null = null) {
  let raw = initial;
  const port = { getItem: vi.fn(() => raw), setItem: vi.fn((_key: string, value: string) => { raw = value; }) };
  const store = createTimetableStore(() => port, () => "generated");
  store.reload();
  return { store, port, replace: (value: string | null) => { raw = value; } };
}

describe("weekly timetable rules", () => {
  it("allows adjacent times and different days, returning sorted normalized copies", () => {
    expect(add({ weekday: 7, name: "  体育  ", location: " A ", teacher: " 王老师 " })[1]).toMatchObject({ name: "体育", location: "A", teacher: "王老师" });
    expect(add({ startTime: "07:00", endTime: "08:00" }).map(c => c.id)).toEqual(["b", "a"]);
    expect(add({ startTime: "09:00", endTime: "09:45" })).toHaveLength(2);
  });
  it.each([["08:00", "09:00"], ["07:00", "08:01"], ["08:30", "12:00"], ["08:15", "08:20"], ["07:00", "11:00"]])("rejects overlap %s–%s", (startTime, endTime) => {
    expect(() => add({ startTime, endTime })).toThrow(/重叠/);
  });
  it.each([{ weekday: 0 }, { weekday: 1.1 }, { weekday: 8 }, { startTime: "8:00" }, { startTime: "00:60" }, { endTime: "24:00" }, { endTime: "09:00\n" }, { endTime: "08:00" }, { endTime: "07:00" }, { name: " " }, { name: "长".repeat(121) }, { teacher: "X".repeat(121) }])("rejects invalid fields %j", changes => {
    expect(() => add(changes as Partial<CourseInput>)).toThrow();
  });
  it("edits without self-conflict; checks conflicts with other courses", () => {
    const courses = add({ weekday: 2 });
    expect(applyTimetableCommand(courses, { type: "edit", id: "a", input: { ...input, location: "101" } }, () => "unused")[0].id).toBe("a");
    expect(() => applyTimetableCommand(courses, { type: "edit", id: "b", input }, () => "unused")).toThrow(/重叠/);
    expect(courses[0].location).toBe("");
    expect(() => applyTimetableCommand(courses, { type: "delete", id: "missing" }, () => "unused")).toThrow(/不存在/);
  });
});

describe("local timetable storage", () => {
  it("server-renders loading and does not access browser storage", () => {
    function View() { return useTimetable().phase; }
    expect(renderToString(createElement(View))).toBe("loading");
  });
  it("round-trips edits and deletion on its own key", () => {
    const { store, port } = fixture();
    expect(store.execute({ type: "add", input })).toBe(true);
    expect(store.execute({ type: "edit", id: "generated", input: { ...input, teacher: "王老师" } })).toBe(true);
    expect(decodeTimetable(port.getItem())[0].teacher).toBe("王老师");
    expect(port.setItem).toHaveBeenCalledWith(TIMETABLE_STORAGE_KEY, port.getItem());
    expect(store.execute({ type: "delete", id: "generated" })).toBe(true);
    expect(decodeTimetable(port.getItem())).toEqual([]);
  });
  it.each(["{", "null", encode([], 2), encode([{ ...course, term: 1 }]), encode([{ ...course, weekday: "1" }]), encode([course, course]), encode([course, { ...course, id: "b" }])])("blocks damage and future schemas without overwriting %s", raw => {
    const { store, port } = fixture(raw);
    expect(store.getSnapshot()).toMatchObject({ phase: "blocked", raw, error: expect.stringMatching(/停止写入/) });
    expect(store.execute({ type: "add", input })).toBe(false);
    expect(port.setItem).not.toHaveBeenCalled();
  });
  it("refuses unseen external changes and old open forms, including a null baseline", () => {
    const { store, port, replace } = fixture();
    const external = encode([course]);
    replace(external);
    expect(store.execute({ type: "add", input })).toBe(false);
    expect(store.getSnapshot()).toMatchObject({ raw: external, courses: [course], error: expect.stringMatching(/已更改/) });
    expect(store.execute({ type: "delete", id: "a" }, null)).toBe(false);
    expect(port.setItem).not.toHaveBeenCalled();
  });
  it("refuses corrupt external changes even before the storage event", () => {
    const { store, replace, port } = fixture(encode([course]));
    replace("damaged");
    expect(store.execute({ type: "delete", id: "a" })).toBe(false);
    expect(store.getSnapshot()).toMatchObject({ phase: "blocked", raw: "damaged", courses: [course] });
    expect(port.setItem).not.toHaveBeenCalled();
  });
  it("read failures disable writes; retry reload recovers", () => {
    const { store, port } = fixture();
    port.getItem.mockImplementationOnce(() => { throw new Error("denied"); });
    expect(store.execute({ type: "add", input })).toBe(false);
    expect(store.getSnapshot().phase).toBe("blocked");
    expect(port.setItem).not.toHaveBeenCalled();
    store.reload();
    expect(store.getSnapshot().phase).toBe("ready");
  });
  it("write failures preserve the displayed snapshot and persisted bytes for retry", () => {
    const { store, port } = fixture(encode([course]));
    const before = store.getSnapshot();
    port.setItem.mockImplementationOnce(() => { throw new Error("quota"); });
    expect(store.execute({ type: "delete", id: "a" })).toBe(false);
    expect(store.getSnapshot()).toMatchObject({ ...before, error: expect.stringMatching(/保存失败/) });
    expect(port.getItem()).toBe(before.raw);
    expect(store.execute({ type: "delete", id: "a" })).toBe(true);
  });
});
