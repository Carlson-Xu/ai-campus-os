# 校园 AI 网关：部署与换模型

默认不出网。模拟器与本机单测不需要密钥，运行测试不等于具备微信部署权限。模型不是排程真值来源，无法保证模型遵循提示；本地可行性判断、候选 ID、严格 JSON 校验与用户确认不能撤掉。

## 1. 准备与部署

1. 本机先运行 `node --test tests/provider-transport.test.cjs tests/campus-agent.test.cjs tests/campus-ai.test.cjs`（Node 22；全是本地假数据）。准备真实小程序 AppID、已开通的云开发环境，以及对**对应环境**有上传云函数、设置运行时/环境变量、管理数据库权限的开发者或管理员账号。只有 AppID、游客模式或能打开开发者工具不代表有这些权限。没有授权就停在本地测试，不要借用个人密钥演示。
2. 云数据库创建 `campus_ai_quota` 集合，禁止小程序端读取和写入；为云函数服务身份授权数据库事务读写。预建文档 `{"_id":"daily","day":"","total":0,"users":{}}`。两 AI 函数共用同一环境额度，每用户每 UTC 日 5 次，间隔 15 秒，环境每天 100 次；失败/超时仍占用，不重试。限制上游调用量≠账单封顶，另设项目限额、并发、告警。
3. 用微信开发者工具导入 `wechat-native` 工程，选择真实项目、正确环境并关联 `cloudfunctions` 根目录。选中 `campusAgent` **整个目录**上传部署（云端安装依赖），包括版本化 prompts、schema 和 diagnostics.js。需要旧通知提取入口时单独上传 `campusAI`；两目录各自独立，不得只传一处共享脚本或引用隔壁目录。选择云平台支持的 Node 18+（必须有原生 fetch、流与 AbortController），函数超时建议至少 20 秒，允许到可信供应商的 HTTPS 出网；无此运行时则不要启用。不要配置公开 HTTP 触发器或无身份代理。
4. 参考[配置模板](../../deployment/campus-agent.env.example)，在**云端函数**环境变量或密钥管理界面逐项设置。模板不是会自动加载的 `.env`；不要把填好值的文件放进任一函数目录或客户端。先保持 `CAMPUS_AI_ENABLED=0`。`CAMPUS_AI_APPID` 必须为实际小程序 AppID，函数通过云 SDK 上下文验证，不能由客户端自报。
5. 先核对供应商、地域、数据保留和费用策略，向学生说明出云字段并允许拒绝；在云端配置生效后再开启 `CAMPUS_AI_ENABLED=1`。客户端在“今日安排 → 设置 → AI 连接与自检”保存相同环境 ID 和开关，不放 endpoint、模型或 key。先运行“云端配置自检”，再按需确认“模型试连”；详见 [AI 连接指南](../../docs/AI_CONNECTION.md)。仓库 config.js 保留默认配置用途。没有同意或云端未启用/不可用均继续使用本地功能。

当前实现使用 `wx-server-sdk` 事件云函数与微信身份上下文；若环境仅提供其他 CloudBase V2 SDK/运行方式，需要先完成身份和事务适配验证，不能直接声称部署兼容。

## 2. 换供应商或模型（不用改业务代码）

| 云端配置 | 示例（域名不可访问） | 作用 |
|---|---|---|
| `OPENAI_API_KEY` | 在密钥管理中填写 | 通过 Authorization Bearer 发给此供应商 |
| `OPENAI_BASE_URL` | `https://provider.invalid/compatible/v1` | API 根路径；自动追加 `/chat/completions`，不要重复写结尾 |
| `OPENAI_MODEL` | 供应商提供的模型 ID | 文本模型；无视觉覆盖时也用于 OCR |

- 保持 AppID 和开关不变，同供应商换模型只改 model；换供应商先停用，将上述三项作为一组更新并发布配置，核对主机/路径/模型白名单再启用。不同云环境可能需要重新部署或切换版本才生效。要同时迁移旧通知提取函数，给它**单独**配置或部署。供应商须兼容 Chat Completions 非流式接口（支持 `messages`、`temperature:0`、`max_tokens`，返回 `choices[0].finish_reason:"stop"` 和字符串 `message.content`）。仅支持 Responses API、工具调用或输出推理过程而非约定 JSON 的模型不可直接替换。
- 旧部署无需改变：当三项 `OPENAI_*` 均未设/为空时，使用完整地址 `CAMPUS_AI_ENDPOINT` + `CAMPUS_AI_KEY` + `CAMPUS_AI_MODEL`。只要任一新字段非空就要求新三项齐全，绝不从旧组借 key。恢复旧组时必须清空所有新三项。服务器只接受 HTTPS；URL 不得有用户名、密码、query、fragment，不跟随重定向。
- 同供应商独立 OCR：仅设 `CAMPUS_VISION_MODEL` 为支持 `image_url` 的视觉模型 ID。跨供应商 OCR：三项 `CAMPUS_VISION_BASE_URL`、`CAMPUS_VISION_API_KEY`、`CAMPUS_VISION_MODEL` **一起**设置，格式同文本组；地址或 key 单独出现就不继承文本凭据。删除视觉覆盖后 OCR 回落至主模型（需支持视觉）；其他模式不受影响。只处理点选的 JPEG/PNG，不向模型传云存储访问令牌。
- 下线：云端开关改 `0`、撤销供应商 key、核对费用与调用记录；若密钥已下发到客户端，删代码不够，须立即轮换。不要记录正文、Markdown、图片、Authorization 或原始上游响应。

## 3. 数据契约和提示词维护

入口：`wx.cloud.callFunction({name:'campusAgent', config:{env:已保存的环境ID}, data:{mode,payload}})`。只返回 `{data:...}` 或 `{error:{code,message}}`，不返回配置。`INPUT` 检查字段/大小；`CONFIG` 检查云端变量组与开关；`AUTH` 核对 AppID/用户身份；`LIMIT` 稍后再试；`UNAVAILABLE` 检查事务权限、HTTPS 出网/上游超时；`FORMAT` 表示模型输出不满足模式契约。不要将输入原文附在排障截图中。

- `ocr`、`classify`、`plan`、`review`、`remind` 的固定系统指令及新增 `habit` 习惯提议均独立保存在 [prompts/v1](./prompts/v1/)，共同安全要求在 [common.txt](./prompts/v1/common.txt)。改语义时复制目录为新版本，在 [prompts.js](./prompts.js) 固定版本、更新 schema/回归，再上传完整函数。不要让客户端指定提示词、路径或版本。
- `habit` 只接受用户主动提交的一段 `narrative`（≤2000）；返回带原文引文的候选，而不是写入指令。`plan` 使用 `goal` 和最多32个本次候选块 `{id,label}`，只允许返回现有块 ID。增强输入可附 `planning:{requiredMinutes,availableMinutes}`，两个值都必须是同一截止前、本地可证实的整数分钟。若需求大于可用量，只接受 `feasibility:'insufficient'`；否则仅接受 `'not_proven'`，不等于必然可行。没有可靠总量时不要猜，省略 planning，继续使用向后兼容的 `{items}`。本地推演与模型建议有冲突时保留本地约束。
- `selectedMarkdown` 仅在用户**单次明确选中并确认**后附在 plan 中，≤2000；否则省略整个字段。不要自动发送档案、所有历史任务或附件；只发当前比较所需的候选摘要，用临时 ID，不需要真实身份。用户资料永远进入 user 而非 system 消息。模型本身无工具；建议仅供核对，不自动更新档案/习惯/课表。

### 连接诊断

- `status`：请求 `{mode:"status",payload:{}}`；校验微信身份与服务端配置，返回 `{data:{stage:"configured",protocol:1}}`。不读额度库、不调用供应商，不代表真实模型可用。
- `probe`：请求 `{mode:"probe",payload:{}}`；同样校验后先扣额度，再发送固定合成文本，返回 `{data:{stage:"connected",protocol:1}}`。不接收学习资料；必须在客户端获得单次同意。32 个输出 token、4 KiB 回包上限；失败仍可能扣额，不自动重试。
- 两模式禁止额外输入字段，不回传地址、模型名、密钥或原始错误；与已有业务共用身份、限额、超时和错误白名单。新增测试 `tests/ai-connection.test.cjs` 可在本机验证。

## 4. 已验证与未验证

[传输测试](../../tests/provider-transport.test.cjs) 启动两个实际监听 127.0.0.1 的 HTTP 服务，仅在测试适配层替换生产 HTTPS 的网络 origin，保留解析出的 path，检查线上同款 fetch 的 Authorization、模型/图片消息、合法与非法 schema，以及上游一直不响应时约10秒终止。测试不需要云 SDK 身份、真实密钥或付费 API，不证明云账号权限、TLS 出网、供应商模型质量或云端部署成功。底层复用 Node 原生 fetch 和既有微信官方 wx-server-sdk，无新增模型 SDK。
