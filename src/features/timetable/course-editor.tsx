import { useEffect, useRef, useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { ConfirmationDialog } from "@/features/tasks/confirmation-dialog";
import { DAYS, dayName } from "./course-views";
import { COURSE_TEXT_LIMIT, type Course, type CourseInput, type Weekday } from "./model";
import s from "./timetable.module.css";

type Props = {
  course: Course | null; day: Weekday; error: string | null; disabled: boolean;
  onSave: (input: CourseInput) => boolean; onDelete: () => boolean; onClose: () => void;
};

export function CourseEditor({ course, day, error, disabled, onSave, onDelete, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const initial = { name: course?.name ?? "", weekday: course?.weekday ?? day, startTime: course?.startTime ?? "", endTime: course?.endTime ?? "", location: course?.location ?? "", teacher: course?.teacher ?? "" };
  const [draft, setDraft] = useState<CourseInput>(initial);
  const [pending, setPending] = useState<"delete" | "discard" | null>(null);
  const [attempted, setAttempted] = useState(false);
  const dirty = (Object.keys(initial) as (keyof CourseInput)[]).some(key => initial[key] !== draft[key]);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  function cancel() { if (dirty) setPending("discard"); else onClose(); }
  const field = <K extends keyof CourseInput,>(key: K, value: CourseInput[K]) => {
    setDraft(prev => ({ ...prev, [key]: value }));
    setAttempted(false);
  };
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setAttempted(true);
    if (onSave(draft)) onClose();
  }
  return <>
    <dialog ref={ref} className={s.editor} aria-labelledby="course-editor-title" onCancel={e => { e.preventDefault(); cancel(); }}>
      <div className={s.editorHeading}><p className="eyebrow">每周重复</p><h2 id="course-editor-title">{course ? "编辑课程" : "新增课程"}</h2></div>
      <form className={`task-form ${s.form}`} onSubmit={submit}>
        <div><label htmlFor="course-name">课程名称</label><input id="course-name" autoFocus required maxLength={COURSE_TEXT_LIMIT} value={draft.name} onChange={e => field("name", e.target.value)} placeholder="例如：线性代数" /></div>
        <div><label htmlFor="course-weekday">上课日</label><select id="course-weekday" value={draft.weekday} onChange={e => field("weekday", Number(e.target.value) as Weekday)}>{DAYS.map(d => <option key={d} value={d}>{dayName(d)}</option>)}</select></div>
        <div className={s.timeFields}>
          <div><label htmlFor="course-start">开始时间</label><input type="time" required id="course-start" value={draft.startTime} onChange={e => field("startTime", e.target.value)} /></div>
          <div><label htmlFor="course-end">结束时间</label><input type="time" required id="course-end" value={draft.endTime} onChange={e => field("endTime", e.target.value)} /></div>
        </div>
        <div><label htmlFor="course-location">上课地点 <span className="field-optional">选填</span></label><input id="course-location" maxLength={COURSE_TEXT_LIMIT} value={draft.location} onChange={e => field("location", e.target.value)} /></div>
        <div><label htmlFor="course-teacher">授课教师 <span className="field-optional">选填</span></label><input id="course-teacher" maxLength={COURSE_TEXT_LIMIT} value={draft.teacher} onChange={e => field("teacher", e.target.value)} /></div>
        {((attempted && error) || disabled) && <div className={s.formError} role="alert">{error ?? "课表暂不可修改。"}{disabled && " 请先关闭表单并重新读取。"}</div>}
        <div className={s.actions}>
          {course && <button type="button" className={s.delete} disabled={disabled} onClick={() => setPending("delete")}><Trash2 size={15} aria-hidden="true" />删除课程</button>}
          <button type="button" className="task-secondary-button" onClick={cancel}>取消</button>
          <button type="submit" className="task-primary-button" disabled={disabled}>{course ? "保存修改" : "保存课程"}</button>
        </div>
      </form>
    </dialog>
    {pending && <ConfirmationDialog title={pending === "delete" ? "删除这门课程？" : "放弃未保存的内容？"} message={pending === "delete" ? `“${course?.name}”将从每周课表移除，此操作无法撤销。` : "本次输入不会保存，已录入的课程不受影响。"} confirmLabel={pending === "delete" ? "确认删除" : "放弃输入"} onCancel={() => setPending(null)} onConfirm={() => {
      setPending(null);
      if (pending === "discard") onClose();
      else { setAttempted(true); if (onDelete()) onClose(); }
    }} />}
  </>;
}
