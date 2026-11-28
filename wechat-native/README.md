# AI Campus OS · 校园学习助手

**在微信里把课程、通知、任务和学习习惯变成一份可调整、可追溯的计划。** 原生小程序，不是网页套壳。离线核心流程不需要 API Key；AI、PDF 解析和云备份是独立的可选服务。

[快速开始](#快速开始) · [功能与状态](#功能与状态) · [手动验收](docs/TESTING.md) · [AI 配置](PERSONAL_ASSISTANT.md) · [架构](#架构) · [贡献](CONTRIBUTING.md)

> **项目状态：可导入的原型，未上架。** 默认不读取真实微信群或学习通，不发送系统推送，也没有公共体验码。没有已验证的线上模型或真机版本。不要把测试数据当作真实课程安排的唯一备份。

当前主导航为 **今日安排 / 待办 / 课程**。课程页包含周课表与课程文件夹；文件夹内部使用 **通知 / 资料 / AI 总结** 分区和来源筛选。详细范围与验收步骤见 [课程工作台说明](docs/COURSE_WORKBENCH.md)。来源标签表示已归档内容的出处，不代表已经接入学习通或群聊监听。

## 快速开始

### 1. 下载并打开

安装[微信开发者工具稳定版](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)并扫码登录，然后任选一种方式取得工程：

- **不装 Git：**打开[main 分支](https://github.com/Carlson-Xu/ai-campus-os/tree/main)，选 **Code → Download ZIP**。解压后找到 `wechat-native`。
- **用 Git：**

  ```sh
  git clone --branch main https://github.com/Carlson-Xu/ai-campus-os.git
  cd ai-campus-os/wechat-native
  ```

在微信开发者工具选 **小程序 → 导入项目**，项目目录选择包含 [`project.config.json`](project.config.json) 的 `wechat-native`，不要选仓库根目录或 `miniprogram` 子目录。用自己有权限的 AppID；没有则看工具是否提供测试号/游客模式，仅做其支持的模拟器操作。导入后点击 **编译**。默认配置不联网请求模型，**不用运行 `npm install`、`npm run dev` 或启动网页服务器**。

### 2. 五分钟走通第一条链路

1. **课程 → 管理**：用本周周一作为第一教学周周一，录入一条测试课程「数据库」。初次打开首页为空是正常的。
2. **待办 → 导入通知 / 待确认 → 查看来源说明**：打开本地演示通知，核对分类、课程和原文。退出再进入一次。**预期：只有一条相同的演示通知；未确认前没有正式任务。** 也可以在收件箱粘贴自己的脱敏测试文字。
3. **收件箱**：选择未来的截止日和时间，填预计耗时并确认一条候选。**预期：任务出现、保留通知来源，不会把“下周二”擅自写成某个日期。**
4. **设置 → 我的学习档案**：写入 `- 禁止：每天 12:00-13:00` 并保存。到 **今日安排 → 选择优先级并排程**，预览再确认。**预期：方案避开课程、睡眠和禁止时段，未确认时不写日程。**

想验证课内自习许可、临时急事重排、无法满足截止时间、Markdown 导入导出或手机扫码，请按[完整手动验收手册](docs/TESTING.md)逐项测试。

## 功能与状态

| 模块 | 默认本机可用 | 启用条件 / 当前边界 |
| --- | --- | --- |
| 今日安排与课程 | 统一时间线；七日彩色课表；按来源打开课程通知和资料 | 小型文字 PDF 导课须部署[私有解析服务](services/pdf-import/)，扫描版不保证识别；内附[合成样例](services/pdf-import/demo-timetable.pdf) |
| 收件箱与截图 | 粘贴后自动保存、合成来源去重、规则归类、逐项确认；截图可手工对照 | AI 识字须配视觉模型；学习通与普通微信群仅有[接入设计](CHANNELS.md) |
| 任务与排程 | 分钟级截止、剩余估时、完成/恢复；单日和跨日方案；单课次授权与急事调整 | 模型可解释本机候选，不可凭空产生时间段；不足就报告缺口，不保证任务完成 |
| Markdown 学习档案 | 保留原话、设置偏好/禁止时段、导入导出 | 仅经单次同意发送所选片段；模型不会覆盖原档，云快照不上传私人习惯档案 |
| 文件、复习与提醒 | 原件本地存储、小型 UTF-8 TXT 分行索引、出处核对、资料提醒 | 文字 PDF 需解析服务；AI 问答/提醒分析需配置。小程序内提醒不等于微信推送 |
| 备份 | 学习记录可导出/恢复 | 可选手动云快照，不是实时同步；附件、原始截图须另存 |

## 启用 AI 或换模型

首次需要真实 AppID、微信云开发环境和权限。先看[云端部署及配额设置](cloudfunctions/campusAgent/README.md)，再按[环境变量模板](deployment/campus-agent.env.example)在**云函数环境**设置 `OPENAI_API_KEY`、`OPENAI_BASE_URL`、`OPENAI_MODEL`、`CAMPUS_AI_APPID` 和 `CAMPUS_AI_ENABLED`。客户端通过 **今日安排 → 设置 → AI 连接与自检** 保存云环境 ID 和开关：先做不调用模型的云端配置自检，再按需确认一次固定文本的模型试连。保存配置不等于已经连通，详情见 [AI 连接指南](docs/AI_CONNECTION.md)。仓库 [config.js](miniprogram/config.js) 仅提供默认配置。不要提交真实密钥，不要把密钥填在小程序里。

供应商须兼容非流式 Chat Completions；OCR 另需视觉输入支持。更换兼容供应商时替换完整的 URL、Key、模型 ID，不必迁移 Markdown 档案。[版本化提示词](cloudfunctions/campusAgent/prompts/v1/) 与 [API 契约](CAMPUS_AGENT.md)说明各任务的输入、输出和校验边界。

## 架构

```text
微信原生页面（录入、核对、确认）
        │
        ▼
业务规则（课次、期限、约束、引用、去重） ──→ 本机记录与附件
        │
        └─ 用户授权请求 ──→ 可选服务（模型网关 / PDF 解析 / 云快照）
```

| 位置 | 职责 |
| --- | --- |
| [`miniprogram/pages`](miniprogram/pages/) | 原生页面、导航及微信交互 |
| [`miniprogram/core`](miniprogram/core/) | 课次展开、任务、排程、学习档案、引用和存储协议 |
| [`cloudfunctions`](cloudfunctions/) | 可选云函数、模型契约、权限与备份 |
| [`services/pdf-import`](services/pdf-import/) | 独立文字 PDF 解析服务，不需要模型 |
| [`tests`](tests/) | Node 规则测试、页面逻辑替身测试、传输与跨模块集成 |

详细的数据流和故障边界见[架构说明](docs/ARCHITECTURE.md)。

## 验证与文档

在仓库根目录运行 `npm run test:native`，或在 `wechat-native` 目录用 Node.js 22 运行 `node --test`。本轮 **158 项原生测试通过**；另用 `miniprogram-compiler@0.2.3` 编译 **17 个 WXML、18 个 WXSS 输入通过**。仓库根目录的 `npm test` 只运行网页 Vitest 测试，避免混用两个执行器。当前未完成新分支的微信开发者工具渲染、扫码真机及真实模型验证。参见[实际验收记录](VERIFICATION.md)。

- **使用者**：[测试手册](docs/TESTING.md) · [学习档案与排程](PERSONAL_ASSISTANT.md) · [复习与资料提醒](STUDY_REMINDERS.md)
- **部署者**：[模型网关](cloudfunctions/campusAgent/README.md) · [截图识别](CAPTURE.md) · [云快照](cloudfunctions/campusSync/README.md)
- **维护者**：[接入与后续清单](HANDOFF.md) · [贡献指南](CONTRIBUTING.md) · [安全报告](SECURITY.md)

## 反馈与许可

欢迎通过 [GitHub Issues](https://github.com/Carlson-Xu/ai-campus-os/issues)提交脱敏的复现步骤和建议。API Key、真实课表、群消息、OPENID、完整日志和私人档案不要贴到公开 Issue；安全问题按[安全说明](SECURITY.md)处理。仓库公开不等于授予开源许可证；项目许可证尚未单独声明，第三方依赖按各自许可使用。

周课表交互参考 [WakeUpSchedule](https://github.com/YZune/WakeUpSchedule) 和 [WakeUp 主界面指南](https://www.wakeup.fun/doc/main_interface.html)：按周翻看、按星期和时间定位课块。微信小程序使用独立实现，未复制上游代码、图标或素材。

文档组织参考 [Home Assistant](https://github.com/home-assistant/core) 的入口分层与 [Immich Quick Start](https://docs.immich.app/overview/quick-start/) 的快速上手编排，未复制项目代码或视觉素材。
