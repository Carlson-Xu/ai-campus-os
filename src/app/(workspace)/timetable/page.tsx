import type { Metadata } from "next";
import { PageHeading } from "@/components/page-heading";
import { TimetableWorkspace } from "@/features/timetable/timetable-workspace";

export const metadata: Metadata = { title: "课程表" };

export default function TimetablePage() {
  return (
    <>
      <PageHeading title="课程表" description="管理每周重复的课程，查看上课时间与地点。" />
      <TimetableWorkspace />
    </>
  );
}
