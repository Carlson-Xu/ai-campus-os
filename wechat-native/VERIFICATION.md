# 本轮交付与验收 · 2026-11-28

本轮在检查点 d27557d 后的 feature/course-workbench 分支迭代。交付是可导入微信开发者工具的原生工程；小程序主导航为今日安排、待办、课程。

## 本轮实际执行

- `npm run test:native` / 原生目录 `node --test`：149 项全部通过。包含课表、归档、来源标记、摘要引用、备份、排程与本地 HTTP 模型传输替身；新增分区切换时的授权与迟到结果保护。
- `npm test`：网页 Vitest 单独收集 tests/unit，4 个文件、89 项通过。修复原命令误收集 node:test 文件的问题。
- `npm run typecheck`、`npm run lint`、`npm run build`：通过。原生 wx/CommonJS 工程由自己的 Node 测试及模板编译校验，不套用 React Lint 规则。
- 固定版本 miniprogram-compiler@0.2.3：17 个注册 WXML 与 18 个 WXSS 输入编译通过，并核对输出包含各输入路径。结果见 compile-results.txt，真实 Node 输出见 test-results.txt。运行方式：`node tools/compile-templates.cjs <工具包目录>`。
- 隔离工作区最初借用依赖链接，Turbopack 拒绝读取工作区外的 Next.js 包；仅移除本轮链接，按锁文件独立 npm ci 后重跑生产构建通过，未动原目录依赖。
- 构建给出 Next.js 安全更新提示；随后 npm audit 核实为 8 项中危、0 高危/严重，Next.js 的报告修复版本为 16.4.6。本轮未升级既有网页依赖，不能宣称零漏洞。

## 未验证及限制

本轮没有发现可用的微信开发者工具窗口；未运行新分支的模拟器整包渲染、安卓/iPhone 真机或真实云模型。因此没有用旧网页截图冒充原生界面截图，模板编译不等于视觉验收。

学习通和普通微信/QQ群自动跟踪尚未接入。现有来源标签仅用于归档，重要通知仍走候选确认；真实 AI 总结需自行配置云函数与模型。本轮模型验证使用替身，不代表已部署或已联网识别。

## 人工验收入口

导入本分支的 wechat-native（包含 project.config.json 的目录）。按 docs/COURSE_WORKBENCH.md 核对三入口、周课表、课程文件夹的通知/资料/AI 总结和今日安排跳转，再按 docs/TESTING.md 检查原有排程与持久化行为。
