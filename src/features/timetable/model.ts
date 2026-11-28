export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface CourseInput {
  name: string;
  weekday: Weekday;
  startTime: string;
  endTime: string;
  location: string;
  teacher: string;
}

export interface Course extends CourseInput { id: string }
export type TimetableCommand =
  | { type: "add"; input: CourseInput }
  | { type: "edit"; id: string; input: CourseInput }
  | { type: "delete"; id: string };

export const COURSE_TEXT_LIMIT = 120;
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function validate(course: Course) {
  if (typeof course.id !== "string" || !course.id.trim()) throw new Error("课程编号无效。");
  if (typeof course.name !== "string" || !course.name.trim() || course.name.length > COURSE_TEXT_LIMIT)
    throw new Error("请输入 1 至 120 字的课程名称。");
  for (const field of [course.location, course.teacher]) {
    if (typeof field !== "string" || field.length > COURSE_TEXT_LIMIT)
      throw new Error("地点和教师各限 120 字。");
  }
  if (!Number.isInteger(course.weekday) || course.weekday < 1 || course.weekday > 7)
    throw new Error("请选择星期一至星期日。");
  for (const time of [course.startTime, course.endTime]) {
    if (typeof time !== "string" || time.length !== 5 || !clock.test(time))
      throw new Error("起止时间须为 24 小时制 HH:mm。");
  }
  if (course.startTime >= course.endTime) throw new Error("结束时间须晚于开始时间。");
}

function ordered(courses: readonly Course[]): Course[] {
  const ids = new Set<string>();
  for (const course of courses) {
    validate(course);
    if (ids.has(course.id)) throw new Error("课程编号重复。");
    ids.add(course.id);
  }
  const sorted = [...courses].sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime));
  for (let i = 1; i < sorted.length; i++) {
    const previous = sorted[i - 1], current = sorted[i];
    if (previous.weekday === current.weekday && previous.endTime > current.startTime)
      throw new Error(`「${previous.name}」与「${current.name}」上课时间重叠，请调整时段。`);
  }
  return sorted;
}

export function applyTimetableCommand(courses: readonly Course[], command: TimetableCommand, newId: () => string): Course[] {
  if (command.type !== "add" && !courses.some((course) => course.id === command.id))
    throw new Error("课程不存在，请重新读取课表。");
  const others = command.type === "add" ? courses : courses.filter((course) => course.id !== command.id);
  if (command.type === "delete") return ordered(others);
  const { name, location, teacher, weekday, startTime, endTime } = command.input;
  return ordered([...others, {
    id: command.type === "add" ? newId() : command.id,
    name: name.trim(), location: location.trim(), teacher: teacher.trim(), weekday, startTime, endTime,
  }]);
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const fields = ["id", "name", "weekday", "startTime", "endTime", "location", "teacher"];

/** Fail closed rather than silently stripping unknown fields or corrupt rows. */
export function decodeTimetable(raw: string | null): Course[] {
  if (raw === null) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!record(value) || value.schemaVersion !== 1 || Object.keys(value).length !== 2 || !Array.isArray(value.courses)) throw new Error();
    for (const course of value.courses) {
      if (!record(course) || Object.keys(course).length !== fields.length || !fields.every(key => Object.hasOwn(course, key))) throw new Error();
    }
    return ordered(value.courses);
  } catch {
    throw new Error("本地课表损坏或版本不兼容，已停止写入以保护原数据。");
  }
}
