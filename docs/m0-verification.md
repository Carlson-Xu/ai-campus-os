# 本地课表与首页联动 · 2026-11-28 验收记录

环境：Windows，Node 22.23.2；依赖沿用仓库锁文件；生产预览使用 127.0.0.1:3126，无数据库或密钥。

| 检查 | 实际结果 |
| --- | --- |
| `npm.cmd run typecheck`、`npm.cmd run lint` | 通过；Lint 零警告 |
| `npm.cmd test -- --pool=threads` | 4 个文件、89 项通过；其中 32 项为课表回归。默认 fork 在本沙箱无法启动，线程池未跳过用例 |
| `npm.cmd run build` | 生产构建通过；首次受限环境在编译后无法启动 TypeScript 子进程，使用获准的构建环境完成 |
| 生产路由 | 首页、课表、任务页均 HTTP 200 |
| 系统 Edge 158，桌面 1440×960、手机模拟视口 390×844 | 每个尺寸使用独立临时浏览器配置；通过下面完整流程，页面无未捕获 JS 异常，三个页面均未超出视口宽度 |

浏览器验收：通过表单录入当天课程 → 修改课程名称及地点 → 刷新核对 → 添加今天截止的任务 → 首页同时出现修改后的课和新任务 → 完成任务、刷新后仍为已完成。手机使用触摸输入模拟，**不是实机或 Safari 验证**。课程、地点与任务均为人工构造的验收输入，不会预置到用户数据中。课表重叠、损坏数据、陈旧写入与空间不足通过单元测试验证，不代表进行了并发压力或磁盘写满实验。

| 页面 | 桌面 | 手机 |
| --- | --- | --- |
| 首页 | [截图](./screenshots/m0-local/desktop-dashboard.png) | [截图](./screenshots/m0-local/mobile-dashboard.png) |
| 课表 | [截图](./screenshots/m0-local/desktop-timetable.png) | [截图](./screenshots/m0-local/mobile-timetable.png) |
| 任务 | [截图](./screenshots/m0-local/desktop-tasks.png) | [截图](./screenshots/m0-local/mobile-tasks.png) |

未发布 GitHub Issue/PR、未进行真实同学试用；日期按浏览器本地时区解释。
