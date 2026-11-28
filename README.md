# AI Campus OS · 校园学习工作台

**把课程、通知、资料和待办整理到一个能每天使用的学习工作台。**

AI Campus OS 面向大学生：打开后看今日课程和待办，把通知核对为任务，把资料归档到课程文件夹，再根据课程、期限和个人优先级安排学习时间。当前主要客户端为 **微信原生小程序**，仓库同时保留早期 Next.js 网页，二者是独立客户端，数据不会自动互通。

[快速体验](#快速体验) · [功能状态](#功能状态) · [AI 连接](#配置-ai-连接) · [测试](#开发与测试) · [小程序说明](wechat-native/README.md) · [版本记录](CHANGELOG.md)

> **当前状态：可导入的本地原型，尚未上架。** 离线核心功能不需要模型密钥。已提供 AI 配置与连接自检入口，但没有内置云环境或公共 AI 服务；本轮没有真实云部署、供应商连通或真机验收。学习通、微信/QQ群自动监听尚未接入。

## 产品组织

主导航只保留三个入口：

| 入口 | 主要用途 |
| --- | --- |
| **今日安排** | 合并当天课程、固定安排和已确认的学习计划；查看临近截止事项，选择优先级后预览排程 |
| **待办** | 新建、修改、完成和恢复任务；从通知收件箱核对候选，再确认加入正式待办 |
| **课程** | 按周查看时间网格；进入每门课程的文件夹，查看 **通知 / 资料 / AI 总结** 并筛选来源 |

```text
手动输入 / 点选聊天文件或截图
          ↓
保留原文 → 核对课程与分类 → 确认通知候选 → 待办
          ↓                              ↓
课程文件夹（通知、资料、来源）       课程 + 期限 + 优先级
          ↓                              ↓
可选 AI 总结，保留出处             预览学习计划 → 确认应用
```

来源标签用于说明材料出处，不表示系统已经获得平台访问权限。模型建议也不会直接替代用户确认或本地时间规则。

## 功能状态

| 模块 | 已有能力 | 条件与边界 |
| --- | --- | --- |
| 周课表 | 教学周、课程时段、单双周设置、七日时间网格、课程管理 | 手动录入可离线使用；文字 PDF 导课需要独立私有解析服务 |
| 任务与计划 | 任务维护、截止时间、剩余估时、优先级；单日/跨日排程预览、冲突与时间缺口反馈 | 先确认再写入；排程不等于保证完成任务，不是系统日历或微信推送 |
| 通知收件箱 | 粘贴原文、规则分类、重复来源识别、逐项确认、来源保留 | AI 提取为可选服务；未识别的相对日期需要用户核对 |
| 课程资料 | 本机附件、通知和资料分区、来源筛选、文本摘录与出处核对 | UTF-8 TXT 可本地索引；其他文件不保证自动提取；扫描 PDF 不保证识别 |
| AI 辅助 | 已有 OCR、归类、计划解释、引用问答/总结、提醒和习惯提议网关 | 需自行部署；用户单次同意后发送所选材料，结果仍需核对 |
| AI 配置与自检 | 设置页保存云环境 ID 与开关；检查云端身份/配置；确认后用固定文本试连模型 | 保存不等于接通；未配置时保留离线能力，不伪造成功状态 |
| 学习档案与备份 | Markdown 习惯档案、本地规则、学习记录导入导出；可选手动云快照 | 云快照不是实时同步；原附件/截图需另存，AI 连接配置不随学习备份迁移 |
| 自动来源接入 | [权限、适配器与风险设计](wechat-native/CHANNELS.md) | **尚未实现**学习通自动采集、固定群聊监听或跨平台后台常驻 |

## 快速体验

### 1. 取得 main 上的代码

- **不使用 Git：**打开 [main 分支](https://github.com/Carlson-Xu/ai-campus-os/tree/main)，点击 **Code → Download ZIP**，解压整个仓库。
- **使用 Git：**

  ```sh
  git clone --branch main https://github.com/Carlson-Xu/ai-campus-os.git
  cd ai-campus-os/wechat-native
  ```

安装并登录[微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)，选择 **小程序 → 导入项目**。目录选 **`wechat-native`**，这一层直接包含 `project.config.json`、`miniprogram` 和 `cloudfunctions`。不要选仓库根目录，也不要选内部 `miniprogram`。

使用自己有权限的 AppID；仓库中的 `touristappid` 只是占位符。没有真实 AppID 时，使用工具提供的游客/测试入口，仅验收其支持的模拟器能力。扫码预览、聊天文件选择与云开发可能需要真实身份和额外权限。

点击 **编译**，应进入“今日安排”，底部显示“今日安排 / 待办 / 课程”。**运行小程序无需启动网页服务器，也无需先安装根目录 npm 依赖。** 默认空白数据正常，不会自动填入虚构课程。

### 2. 用脱敏样例走通主流程

1. 在 **课程 → 管理** 设置第一教学周周一，添加一门测试课程。
2. 在 **待办** 新建一项任务，设置截止时间、估时和课程；尝试编辑、完成与恢复。
3. 从 **待办 → 导入通知 / 待确认** 粘贴测试通知，核对原文、课程和日期后确认候选，检查正式任务及其来源。
4. 打开 **今日安排**，选择任务优先级并生成方案，核对课程和空闲时间后再确认。
5. 打开对应 **课程文件夹**，查看通知/资料分区与来源筛选。重启后检查记录；有真实材料时先备份，不要直接清除数据。

完整步骤见[模拟器与真机测试手册](wechat-native/docs/TESTING.md)；本轮范围见[课程工作台说明](wechat-native/docs/COURSE_WORKBENCH.md)。

## 配置 AI 连接

**没有云环境或 API Key 时，可以先使用离线功能；不需要为了打开项目购买服务。**

1. 准备有权限的真实小程序 AppID、对应微信云开发环境和兼容 Chat Completions 的模型服务。
2. 按[部署手册](wechat-native/cloudfunctions/campusAgent/README.md)部署完整 `campusAgent`，创建仅服务端可读写的额度集合；通知提取另需 `campusAI`。按[环境变量模板](wechat-native/deployment/campus-agent.env.example)在**云函数服务端**配置：

   | 变量 | 含义 |
   | --- | --- |
   | `CAMPUS_AI_APPID` | 允许调用的真实小程序 AppID |
   | `CAMPUS_AI_ENABLED` | 服务端开关，配置完成后设为 `1` |
   | `OPENAI_BASE_URL` | 供应商 HTTPS API 根路径，代码追加 `/chat/completions` |
   | `OPENAI_API_KEY` | 服务端密钥，不写进客户端、Git 或聊天 |
   | `OPENAI_MODEL` | 供应商支持的模型 ID；OCR 另要求视觉输入能力 |

3. 在 **今日安排 → 设置 → AI 连接与自检** 填云环境 ID，保存。可先关闭 AI 入口做“云端配置自检”；开启后须再保存才能试连模型。
4. 点击 **云端配置自检**：只验证调用身份和模型配置格式，**不调用模型、不扣模型额度，也不证明数据库和供应商可用**。
5. 点击 **模型试连** 并确认：只发送固定测试文本，不发送课程/任务/通知/资料；会占用一次额度，可能产生供应商费用。通过才显示本次模型试连成功，不代表 OCR 等全部能力都已验收。

完整设置、错误定位、接口示例与验证边界见 **[AI 连接指南](wechat-native/docs/AI_CONNECTION.md)**。本机只保存云环境 ID 和开关，地址、模型与密钥均在服务端；换兼容模型通常只需调整云函数变量。当前工程使用 `wx-server-sdk` 事件云函数，其他云函数产品/运行时需单独验证适配。

## 技术结构

小程序页面处理展示和确认，`core` 承担数据与规则；模型通过可选云网关访问，不直接从客户端请求供应商。

```text
ai-campus-os/
├─ wechat-native/                 # 当前主客户端
│  ├─ miniprogram/
│  │  ├─ pages/                   # 原生页面与导航
│  │  ├─ core/                    # 任务、课表、排程、引用、存储、AI 连接
│  │  └─ config.js                # 无密钥的默认配置
│  ├─ cloudfunctions/             # 可选 AI 网关与手动云备份
│  ├─ services/pdf-import/        # 可选私有文字 PDF 解析器
│  ├─ tests/                      # Node 原生测试与传输替身
│  └─ docs/                       # 导入、接入、课程工作台与测试指南
├─ src/                          # 保留的 Next.js 网页客户端
├─ tests/unit/                   # 网页 Vitest 测试
├─ AI_Campus_OS_Blueprint_v1.md   # 初始开发蓝图，历史阶段以版本记录为准
├─ CHANGELOG.md
└─ LEARNING_LOG.md
```

默认记录与文件存放在当前小程序的本机空间。可选请求遵循“选择材料 → 说明范围 → 同意 → 请求 → 校验 → 用户确认”，模型不能直接写入课程或任务。架构细节见[模块说明](wechat-native/docs/ARCHITECTURE.md)与[接口契约](wechat-native/CAMPUS_AGENT.md)。

## 开发与测试

开发测试使用 Node.js 22.12+（22.x）或兼容 Node 24。以下命令在仓库根目录运行；PowerShell 如限制脚本执行，可用 `npm.cmd`。

```sh
npm ci
npm run test:native
npm test
npm run typecheck
npm run lint
npm run build
```

`test:native` 运行小程序的 Node 测试；`npm test` 只运行网页 Vitest 测试。原生模板另有[官方编译器校验脚本](wechat-native/tools/compile-templates.cjs)。实际执行结果和未测项目集中记录在[验收记录](wechat-native/VERIFICATION.md)，不把本地替身测试写成真实云端连接成功。

早期网页仍可单独启动：`npm run dev`，打开 `http://localhost:3000`。它包含浏览器本地课表、任务和首页汇总；**这个地址不会显示微信原生界面**。网页数据保存在对应浏览器/域名/端口，详见[网页模块说明](docs/local-workbench.md)。

## 当前限制与隐私

- 尚未完成本轮微信开发者工具视觉验收、安卓/iPhone 真机与真实模型联调；没有公共体验码，不宣称上线。
- 未接入真实学习通和群聊自动跟踪；来源名称、规则分类和本地演示通知不代表已获得平台连接。
- 本机数据没有自动跨设备同步；清除应用空间、卸载或设备故障可能丢失记录。学习记录 JSON 是明文，原始附件须单独保存。
- AI 输出可能错误。引用校验仅证明引文存在，不能保证总结、分类和建议正确；不要用唯一一份真实资料做测试。
- 现有网页依赖审计仍有 8 项中危、0 项高危/严重报告，详情见[验收记录](wechat-native/VERIFICATION.md)；本轮没有以功能改动掩盖或绕过依赖检查。

## 继续阅读与参与

- **使用与验收：**[小程序介绍](wechat-native/README.md) · [测试手册](wechat-native/docs/TESTING.md) · [学习档案与排程](wechat-native/PERSONAL_ASSISTANT.md)
- **部署与接入：**[AI 连接](wechat-native/docs/AI_CONNECTION.md) · [模型网关](wechat-native/cloudfunctions/campusAgent/README.md) · [外部来源规划](wechat-native/CHANNELS.md) · [后续清单](wechat-native/HANDOFF.md)
- **开发记录：**[CHANGELOG](CHANGELOG.md) · [学习日志](LEARNING_LOG.md) · [贡献指南](wechat-native/CONTRIBUTING.md) · [安全说明](wechat-native/SECURITY.md)

问题与建议请附脱敏复现步骤提交到 [GitHub Issues](https://github.com/Carlson-Xu/ai-campus-os/issues)。不要公开真实通知、群聊天、API Key、OPENID 或私人学习档案。

项目由软件工程学生许鑫提出需求并参与学习，Codex 辅助完成实现、调试和文档；学习日志区分辅助产出与个人独立练习。周课表交互参考 [WakeUpSchedule](https://github.com/YZune/WakeUpSchedule) 和[界面指南](https://www.wakeup.fun/doc/main_interface.html)，使用本仓库独立实现，未复制其代码、图标或素材。沿用微信官方 SDK 与 Node 原生能力，本轮未增加产品运行时依赖。

仓库公开不等于授予开源许可：项目自身许可证尚未单独声明；第三方依赖依照各自许可证使用。文档编排参考 [Home Assistant](https://github.com/home-assistant/core) 与 [Immich Quick Start](https://docs.immich.app/overview/quick-start/) 的分层入口，未复制其代码或视觉素材。
