"use client";

import Link from "next/link";
import { ArrowRight, Circle, ListTodo, Plus } from "lucide-react";
import { useTasks } from "../tasks/use-tasks";
import { isOverdue, localToday } from "../tasks/model";
import { upcomingTasks } from "../tasks/presentation";

import { TodayCourses } from "./today-courses";
import { useLocalDate } from "./use-local-date";

export function DashboardOverview() {
  const { phase, tasks } = useTasks();
  const recent = upcomingTasks(tasks);
  const now = useLocalDate();
  const today = now ? localToday(now) : "";

  return (
    <>
      <div className="dashboard-context">
        <div>
          <span className="eyebrow">今日概览</span>
          <p>
            {!now
              ? "正在读取本地日期…"
              : now.toLocaleDateString("zh-CN", {
                  month: "long",
                  day: "numeric",
                  weekday: "long",
                })}
          </p>
        </div>
        <Link className="task-primary-button" href="/tasks#task-editor">
          <Plus size={16} aria-hidden="true" />
          新增任务
        </Link>
      </div>
      <div className="dashboard-grid">
        <TodayCourses date={now} />
        <section className="panel" aria-labelledby="upcoming-title">
          <div className="section-heading">
            <div className="section-title-with-icon">
              <ListTodo size={18} aria-hidden="true" />
              <h2 id="upcoming-title">近期任务</h2>
            </div>
            <Link className="text-link" href="/tasks">
              全部任务
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
          {phase === "loading" ? (
            <p className="overview-message" role="status">
              正在读取本地任务…
            </p>
          ) : phase === "blocked" ? (
            <div className="overview-message" role="alert">
              <h3>本地任务暂时无法读取</h3>
              <p>请前往任务页处理存储问题，原数据未被覆盖。</p>
              <Link href="/tasks" className="text-link">
                前往任务页
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          ) : recent.length ? (
            <ul className="overview-tasks">
              {recent.map((task) => (
                <li key={task.id}>
                  <Circle size={16} aria-hidden="true" />
                  <div>
                    <Link href="/tasks" className="overview-task-title">
                      {task.title}
                    </Link>
                    <p className={isOverdue(task, today) ? "task-overdue" : ""}>
                      {task.dueDate ? (
                        <>
                          <time dateTime={task.dueDate}>{task.dueDate}</time>
                          {isOverdue(task, today)
                            ? " · 已逾期"
                            : task.dueDate === today
                              ? " · 今天截止"
                              : " 截止"}
                        </>
                      ) : (
                        "未设置截止日期"
                      )}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty-state">
              <span className="empty-icon">
                <ListTodo size={24} aria-hidden="true" />
              </span>
              <h3>{tasks.length ? "待办已全部完成" : "暂无待完成任务"}</h3>
              <p>在任务页添加作业、复习或个人计划。</p>
              <Link href="/tasks#task-editor" className="text-link">
                添加任务
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          )}
          <div className="panel-footnote">
            按截止日期排序 · 最多展示 5 项未完成任务
          </div>
        </section>
      </div>
      <p className="preview-note">
        课表与任务仅保存在当前浏览器。清除站点数据会移除记录。
      </p>
    </>
  );
}
