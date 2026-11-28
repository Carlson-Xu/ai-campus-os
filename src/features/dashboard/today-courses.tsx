import Link from "next/link";
import { ArrowRight, CalendarDays, MapPin } from "lucide-react";
import { useTimetable } from "../timetable/use-timetable";

export function TodayCourses({ date }: { date: Date | null }) {
  const { courses, phase } = useTimetable();
  const weekday = date && (date.getDay() || 7);
  const today = courses.filter(course => course.weekday === weekday);
  return (
    <section className="panel" aria-labelledby="today-courses-title">
      <div className="section-heading">
        <div className="section-title-with-icon"><CalendarDays size={18} aria-hidden="true" /><h2 id="today-courses-title">今日课程</h2></div>
        <Link className="text-link" href="/timetable">查看课表 <ArrowRight size={14} aria-hidden="true" /></Link>
      </div>
      {phase === "blocked" ? <p className="overview-message" role="alert">暂时无法读取课程。请到课表页检查本地数据。</p>
        : phase === "loading" || !date ? <p className="overview-message" role="status">正在读取本地课表…</p>
        : today.length ? <ol className="daily-lessons">{today.map(course => (
          <li key={course.id}>
            <div className="lesson-clock"><time>{course.startTime}</time><time>{course.endTime}</time></div>
            <div><strong>{course.name}</strong><p><MapPin size={13} aria-hidden="true" />{course.location || "未填地点"}{course.teacher && ` · ${course.teacher}`}</p></div>
          </li>
        ))}</ol> : <div className="empty-state course-empty">
          <span className="empty-icon"><CalendarDays size={24} aria-hidden="true" /></span>
          <h3>{courses.length ? "今天没有已录入的课程" : "从第一节课开始"}</h3>
          <p>{courses.length ? "仅按已保存的每周课表显示。" : "在课表里录入上课时间和地点，今天的课会自动出现在这里。"}</p>
          {!courses.length && <Link className="text-link" href="/timetable">去录入课程 <ArrowRight size={14} aria-hidden="true" /></Link>}
        </div>}
      <div className="panel-footnote">按开始时间排列 · 每周重复课表</div>
    </section>
  );
}
