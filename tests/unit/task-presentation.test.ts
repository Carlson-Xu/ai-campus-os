import { describe, expect, it } from "vitest";
import { upcomingTasks } from "../../src/features/tasks/presentation";
import type { Task } from "../../src/features/tasks/model";

function task(
  id: string,
  dueDate: string | null,
  status: Task["status"] = "todo",
): Task {
  return {
    id,
    title: id,
    dueDate,
    status,
    notes: "",
    createdAt: "2026-10-27T00:00:00.000Z",
    updatedAt: "2026-10-27T00:00:00.000Z",
  };
}

describe("dashboard read-only task presentation", () => {
  it("orders deadlines before undated tasks and excludes completed tasks", () => {
    const source = [
      task("undated", null),
      task("later", "2026-11-01"),
      task("done", "2026-10-01", "done"),
      task("overdue", "2026-10-01"),
    ];
    const original = [...source];
    expect(upcomingTasks(source).map((item) => item.id)).toEqual([
      "overdue",
      "later",
      "undated",
    ]);
    expect(source).toEqual(original);
  });
  it("keeps equal deadlines in the original order and limits the view to five", () => {
    const source = Array.from({ length: 7 }, (_, index) =>
      task(String(index), "2026-10-30"),
    );
    expect(upcomingTasks(source).map((item) => item.id)).toEqual([
      "0",
      "1",
      "2",
      "3",
      "4",
    ]);
    expect(source).toHaveLength(7);
  });
  it("returns an empty view when no pending tasks exist", () => {
    expect(upcomingTasks([])).toEqual([]);
    expect(upcomingTasks([task("done", null, "done")])).toEqual([]);
  });
});
