import type { Metadata } from "next";
import { PageHeading } from "@/components/page-heading";
import { TaskWorkspace } from "@/features/tasks/task-workspace";

export const metadata: Metadata = { title: "任务管理" };

export default function TasksPage() {
  return (
    <>
      <PageHeading
        title="任务管理"
        description="管理作业、复习与个人计划，跟进每一项待办。"
      />
      <TaskWorkspace />
    </>
  );
}
