import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { TaskWorkspace } from "../../src/features/tasks/task-workspace";
import { DashboardOverview } from "../../src/features/dashboard/dashboard-overview";

it("server-renders a stable loading state without window or localStorage", () => {
  expect(typeof window).toBe("undefined");
  const html = renderToString(createElement(TaskWorkspace));
  expect(html).toContain("正在读取本地任务");
  expect(html).not.toContain("还没有任务");
});

it("server-renders the dashboard without browser storage or an assumed empty list", () => {
  expect(typeof window).toBe("undefined");
  const html = renderToString(createElement(DashboardOverview));
  expect(html).toContain("正在读取本地任务");
  expect(html).not.toContain("暂无待完成任务");
  expect(html).not.toContain("待办已全部完成");
});
