import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "AI Campus OS", template: "%s · AI Campus OS" },
  description: "大学生个人学习工作台。支持本地任务管理，课程表为布局预览。",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
