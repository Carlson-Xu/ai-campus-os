"use client";

import { useRef, useState } from "react";
import { CalendarDays, Plus } from "lucide-react";
import { CourseEditor } from "./course-editor";
import { DayAgenda, WeekGrid } from "./course-views";
import { useTimetable } from "./use-timetable";
import type { Course, Weekday } from "./model";
import s from "./timetable.module.css";

export function TimetableWorkspace() {
  const { courses, phase, error, raw, reload, execute } = useTimetable();
  const [editor, setEditor] = useState<{ course: Course | null; base: string | null } | null>(null);
  const [day, setDay] = useState<Weekday>(() => (new Date().getDay() || 7) as Weekday);
  const [notice, setNotice] = useState("");
  const [backupError, setBackupError] = useState("");
  const add = useRef<HTMLButtonElement>(null);
  function open(course: Course | null) {
    setNotice("");
    setEditor({ course, base: raw });
  }
  function backup() {
    if (raw === null) return;
    try {
      const url = URL.createObjectURL(new Blob([raw], { type: "text/plain;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "ai-campus-os-timetable-backup.txt";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setBackupError("");
    } catch { setBackupError("未能下载备份，请检查浏览器的下载权限后重试。"); }
  }
  if (phase === "loading") return <p className={`panel ${s.loading}`} role="status">正在读取本地课表……</p>;
  const disabled = phase !== "ready";
  return <>
    {error && (!editor || disabled) && <div className="task-error" role="alert"><strong>{disabled ? "课表数据已保护，暂不可修改" : "本次操作未保存"}</strong><p>{error}</p>
      {disabled && courses.length > 0 && <p>下方为上次成功读取的课程，不一定是最新安排。</p>}
      <div className={s.recovery}><button type="button" onClick={() => { reload(); setNotice(""); setBackupError(""); }}>重新读取</button>
        {raw !== null && <button type="button" onClick={backup}>下载原文备份</button>}
      </div>{backupError && <p>{backupError}</p>}
    </div>}
    <p role="status" className={s.notice}>{!error && notice}</p>
    <section className="panel" aria-labelledby="timetable-title">
      <div className="section-heading"><div className="section-title-with-icon"><CalendarDays size={18} aria-hidden="true" /><div><h2 id="timetable-title">一周课表</h2><p>{disabled ? "等待恢复读取" : `每周重复 · 共 ${courses.length} 节课`}</p></div></div>
        <button type="button" ref={add} className="task-primary-button" disabled={disabled} onClick={() => open(null)}><Plus size={16} aria-hidden="true" />新增课程</button>
      </div>
      {disabled && !courses.length ? <p className={s.loading}>暂时无法显示课程。重新读取不会清空或覆盖原数据。</p> : <>
        <WeekGrid courses={courses} onEdit={open} disabled={disabled} />
        <DayAgenda courses={courses} day={day} onDay={setDay} onEdit={open} disabled={disabled} />
        {!!courses.length && <p className="panel-footnote">选择一门课程可查看详情、修改或删除。</p>}
      </>}
    </section>
    <p className="preview-note">仅保存在当前浏览器，不跨设备同步。清除站点数据或退出无痕模式可能丢失课表。</p>
    {editor && <CourseEditor course={editor.course} day={day} error={error} disabled={disabled} onClose={() => setEditor(null)} onSave={input => {
      const ok = editor.course ? execute({ type: "edit", id: editor.course.id, input }, editor.base) : execute({ type: "add", input });
      if (ok) { setDay(input.weekday); setNotice(editor.course ? "课程修改已保存。" : "课程已添加并保存。"); requestAnimationFrame(() => { if (document.activeElement === document.body) add.current?.focus(); }); }
      return ok;
    }} onDelete={() => {
      if (!editor.course) return false;
      const ok = execute({ type: "delete", id: editor.course.id }, editor.base);
      if (ok) { setNotice("课程已删除。"); requestAnimationFrame(() => add.current?.focus()); }
      return ok;
    }} />}
  </>;
}
