"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, House, ListTodo } from "lucide-react";

const navigation = [
  { href: "/dashboard", label: "首页", icon: House },
  { href: "/timetable", label: "课程表", icon: CalendarDays },
  { href: "/tasks", label: "任务管理", icon: ListTodo },
];

export function Navigation({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname();

  return (
    <nav
      aria-label={mobile ? "手机主导航" : "主导航"}
      className={mobile ? "mobile-navigation" : "desktop-navigation"}
    >
      {navigation.map((item) => {
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`nav-link ${active ? "nav-link-active" : ""}`}
          >
            <item.icon size={18} aria-hidden="true" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
