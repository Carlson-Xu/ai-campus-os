"use client";

import { isOverdue, localToday, type Task } from "./model";
import {
  CalendarDays,
  Check,
  Circle,
  ListTodo,
  Pencil,
  Trash2,
} from "lucide-react";

export function TaskList({
  tasks,
  disabled,
  onEdit,
  onStatus,
  onDelete,
}: {
  tasks: readonly Task[];
  disabled: boolean;
  onEdit: (task: Task) => void;
  onStatus: (task: Task) => void;
  onDelete: (task: Task) => void;
}) {
  const today = localToday();
  if (!tasks.length)
    return (
      <div className="empty-state py-16">
        <span className="empty-icon large" aria-hidden="true">
          <ListTodo size={24} />
        </span>
        <h3>暂无任务</h3>
        <p>还没有任务。填写标题，添加你的第一条学习待办。</p>
        <p>你添加的内容只保存在当前浏览器。</p>
      </div>
    );
  return (
    <div className="task-groups">
      {(["todo", "done"] as const).map((status) => {
        const group = tasks.filter((task) => task.status === status);
        if (!group.length) return null;
        return (
          <section key={status} aria-labelledby={`group-${status}`}>
            <h3 id={`group-${status}`} className="task-group-title">
              {status === "todo" ? "待完成" : "已完成"}
              <span>{group.length}</span>
            </h3>
            <ul>
              {group.map((task) => (
                <li
                  key={task.id}
                  className={`task-card ${task.status === "done" ? "task-card-done" : ""}`}
                >
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      className="task-status-button"
                      disabled={disabled}
                      onClick={() => onStatus(task)}
                      aria-pressed={task.status === "done"}
                      aria-label={`${task.status === "done" ? "恢复未完成" : "标记完成"}：${task.title}`}
                    >
                      {task.status === "done" ? (
                        <Check size={18} aria-hidden="true" />
                      ) : (
                        <Circle size={18} aria-hidden="true" />
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <h4 className="task-card-title">{task.title}</h4>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span
                          className={`task-deadline ${isOverdue(task, today) ? "task-overdue" : ""}`}
                        >
                          <CalendarDays size={13} aria-hidden="true" />
                          {task.dueDate ? (
                            <>
                              <time dateTime={task.dueDate}>
                                {task.dueDate}
                              </time>{" "}
                              截止
                              {isOverdue(task, today)
                                ? " · 已逾期"
                                : task.dueDate === today &&
                                    task.status === "todo"
                                  ? " · 今天"
                                  : ""}
                            </>
                          ) : (
                            "未设置截止日期"
                          )}
                        </span>
                      </div>
                      {task.notes && <p className="task-notes">{task.notes}</p>}
                    </div>
                  </div>
                  <div className="task-card-actions">
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onEdit(task)}
                      aria-label={`编辑：${task.title}`}
                    >
                      <Pencil size={14} aria-hidden="true" />
                      <span>编辑</span>
                    </button>
                    <button
                      type="button"
                      disabled={disabled}
                      className="task-delete-button"
                      onClick={() => onDelete(task)}
                      aria-label={`删除：${task.title}`}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      <span>删除</span>
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
