import type { Task } from "./model";

// A read-only view: never sort the store's array in place or write derived data.
export function upcomingTasks(tasks: readonly Task[]): Task[] {
  return tasks
    .filter((task) => task.status === "todo")
    .sort((a, b) => {
      if (a.dueDate === b.dueDate) return 0;
      if (!a.dueDate) return 1;
      if (!b.dueDate) return -1;
      return a.dueDate < b.dueDate ? -1 : 1;
    })
    .slice(0, 5);
}
