import Link from "next/link";
import { Navigation } from "@/components/navigation";
import { BookOpen, HardDrive } from "lucide-react";

export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen">
      <a className="skip-link" href="#main-content">
        跳到主要内容
      </a>
      <aside className="sidebar">
        <Link
          href="/dashboard"
          className="brand"
          aria-label="AI Campus OS 首页"
        >
          <span className="brand-mark" aria-hidden="true">
            <BookOpen size={19} />
          </span>
          <span>
            Campus OS<small>个人学习工作台</small>
          </span>
        </Link>
        <p className="sidebar-label">学习空间</p>
        <Navigation />
        <div className="sidebar-note">
          <HardDrive size={16} aria-hidden="true" />
          <div>
            <strong>本地工作空间</strong>
            <p>课程和任务保存在当前浏览器</p>
          </div>
        </div>
        <p className="sidebar-footer">
          AI Campus OS <span>M0</span>
        </p>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <Link href="/dashboard" className="font-semibold tracking-tight">
            <span className="topbar-product">
              Campus OS <span>/</span>{" "}
            </span>
            我的学习空间
          </Link>
          <span className="demo-badge">
            <span aria-hidden="true" />
            本地版
          </span>
        </header>
        <main id="main-content" tabIndex={-1} className="main-content">
          {children}
        </main>
        <footer className="content-footer">
          <span>AI Campus OS</span>
          <span>本地存储 · 无云端同步</span>
        </footer>
      </div>
      <div className="mobile-nav-container">
        <Navigation mobile />
      </div>
    </div>
  );
}
