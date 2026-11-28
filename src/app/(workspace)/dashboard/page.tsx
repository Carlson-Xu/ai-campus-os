import type { Metadata } from "next";
import { PageHeading } from "@/components/page-heading";
import { DashboardOverview } from "@/features/dashboard/dashboard-overview";

export const metadata: Metadata = { title: "首页" };

export default function DashboardPage() {
  return (
    <>
      <PageHeading
        title="首页"
        description="今天的课程与近期任务，集中在这里。"
      />
      <DashboardOverview />
    </>
  );
}
