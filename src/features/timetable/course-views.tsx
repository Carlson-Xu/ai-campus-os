import { CalendarDays, ChevronRight, MapPin } from "lucide-react";
import type { Course, Weekday } from "./model";
import s from "./timetable.module.css";

export const DAYS: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 7];
export const dayName = (day: Weekday) => `周${"一二三四五六日"[day - 1]}`;
type ViewProps = { courses: readonly Course[]; onEdit: (course: Course) => void; disabled: boolean };

function Empty({ day }: { day?: Weekday }) {
  return <div className={s.empty}>
    <CalendarDays size={26} aria-hidden="true" />
    <h3>{day ? `${dayName(day)}没有已录入的课程` : "还没有课程"}</h3>
    <p>{day ? "可切换日期查看，或新增这一天的课程。" : "点击“新增课程”，开始安排每周的学习。"}</p>
  </div>;
}

function CourseCard({ course: c, onEdit, disabled }: Omit<ViewProps, "courses"> & { course: Course }) {
  return <button type="button" className={s.card} data-tone={(c.weekday - 1) % 4} disabled={disabled}
    onClick={() => onEdit(c)} aria-label={`编辑课程：${c.name}，${dayName(c.weekday)} ${c.startTime} 至 ${c.endTime}${c.location ? `，${c.location}` : ""}${c.teacher ? `，${c.teacher}` : ""}`}>
    <span className={s.cardTime}>{c.startTime}–{c.endTime}</span>
    <strong>{c.name}</strong>
    {c.location && <span className={s.location}><MapPin size={12} aria-hidden="true" />{c.location}</span>}
    {c.teacher && <span className={s.teacher}>{c.teacher}</span>}
    <ChevronRight className={s.chevron} size={16} aria-hidden="true" />
  </button>;
}

// Each distinct boundary creates a row; a course spans every interval it occupies.
// No assumed campus bell schedule, and a five-minute class remains a usable target.
export function WeekGrid({ courses, onEdit, disabled }: ViewProps) {
  const times = [...new Set(courses.flatMap(c => [c.startTime, c.endTime]))].sort();
  const boundaries = new Map(times.map((t, i) => [t, i]));
  const byDay = DAYS.map(day => courses.filter(c => c.weekday === day));
  const next = DAYS.map(() => 0);
  return <div className={s.desktop}><table className={s.grid}>
    <caption className="sr-only">每周重复的课程。行表示已录入课程的起止时刻，列表示星期。选择课程可编辑。</caption>
    <thead><tr><th scope="col">时间</th>{DAYS.map(day => <th key={day} scope="col">{dayName(day)}</th>)}</tr></thead>
    <tbody>{!times.length ? <tr><td colSpan={8}><Empty /></td></tr> : times.slice(0, -1).map((time, index) => <tr key={time}>
      <th scope="row"><time>{time}</time><span className={s.until}>{times[index + 1]}</span></th>
      {DAYS.map((day, d) => {
        const list = byDay[d];
        while (list[next[d]] && list[next[d]].endTime <= time) next[d]++;
        const c = list[next[d]];
        if (!c || c.startTime > time) return <td key={day} />;
        if (c.startTime < time) return null;
        return <td key={day} rowSpan={boundaries.get(c.endTime)! - index}><CourseCard course={c} onEdit={onEdit} disabled={disabled} /></td>;
      })}
    </tr>)}</tbody>
  </table></div>;
}

export function DayAgenda({ courses, day, onDay, onEdit, disabled }: ViewProps & { day: Weekday; onDay: (day: Weekday) => void }) {
  const todays = courses.filter(c => c.weekday === day);
  return <div className={s.mobile}>
    <div className={s.days} role="group" aria-label="选择星期">{DAYS.map(d => <button type="button" key={d} aria-pressed={d === day} onClick={() => onDay(d)}>{dayName(d)}</button>)}</div>
    <h3 className={s.dayHeading}>{dayName(day)}课程 <span>{todays.length} 节</span></h3>
    {todays.length ? <ul className={s.agenda}>{todays.map(c => <li key={c.id}><CourseCard course={c} onEdit={onEdit} disabled={disabled} /></li>)}</ul> : <Empty day={day} />}
  </div>;
}
