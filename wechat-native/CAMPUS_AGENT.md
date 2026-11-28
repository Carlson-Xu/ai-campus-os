# campusAgent 接口契约

客户端 `const {callAgent,isEnabled} = require('../../core/agent-api')`；`isEnabled()` 返回布尔，`await callAgent(mode, payload)` 直接返回下表对象，失败抛带 `code` 的 Error，不伪造结果。云函数请求 `{mode,payload}`，成功 `{data:对象}`，失败 `{error:{code,message}}`。严格匹配字段；表中字段全部必需。

|mode|payload|返回|
|---|---|---|
|ocr|`{mimeType:'image/jpeg'或'image/png',base64:'无前缀标准base64'}`（解码后最多 1 MiB）|`{text}`（最多4000字，保留换行）|
|classify|`{purpose:'archive'或'task',text}`（最多4000字）|`{category:'task'或'course'或'material'或'notice'或'other',title,summary,priority:'high'或'medium'或'low',steps:[字符串]}`|
|plan|`{goal,blocks:[{id,label}]}`（最多32个候选块，label 含起止时间等，goal 最多2000字含任务偏好）|`{items:[{blockId,action,reason}]}`（只选给定 id，不重复）|
|review|`{question,sources:[{id,text}]}`|`{items:[{sourceId,quote,answer}]}`（quote 必须逐字属于对应来源）|
|remind|`{sources:[{id,text}]}`|`{items:[{sourceId,quote,title,reason}]}`（提示而非自动日历事件）|

sources 1–12 条，每条 text 至多4000字，合计8000字；question 至多500字。标识符使用最多80字非空字符串；blocks.label 最多240字。允许空输出列表，不代表网关失败。关闭、无密钥或失败时由页面明确提示，保留本地能力。

## 连接诊断（独立于业务模式）

客户端 `await require('../../core/agent-api').checkConnection(false)` 检查云配置，参数 `true` 试连模型。实际请求 `status` / `probe`，payload 必须为空对象，无额外字段；返回分别为 `{stage:'configured',protocol:1}` / `{stage:'connected',protocol:1}`，仍包裹在云函数 `{data}` 中。

`status` 验证身份与配置格式但不调用模型、不消耗额度；`probe` 经客户端单次确认后扣额并仅发送固定合成文本。两者不回传模型或凭据。配置成功不等于模型连通；详见[连接指南](docs/AI_CONNECTION.md)。

## 启用、限额和安全

1. 默认不需要云环境。部署前请在受控测试环境配置真实小程序 AppID，确认供应商隐私/留存条款，不将敏感截图或第三方资料未经允许发送。页面逐次说明将发送的内容；网关不读全库、不管理同意、不自动写任务。服务器端校验出处仅代表引文存在，不代表推论正确。
2. 与旧 `campusAI` **共用**云环境和服务端集合 `campus_ai_quota`，禁止客户端读写。只在首次初始化时创建 `{"_id":"daily","day":"","total":0,"users":{}}`，不要重置正在使用的记录。事务在发请求之前扣额：两个函数合计每人 5 次/UTC 日、全局 100 次/UTC 日、同日同人间隔至少 15 秒。上游失败亦消耗额度；无凭证、身份不符、非法请求不消耗。数据库不可用不调用模型。
3. 分别部署受影响的 `campusAgent` 和 `campusAI`（Node 18+，云端安装生产依赖）。两者独立打包，`gateway-runtime.js` 在两个函数中内容相同并用测试防止漂移。每个函数按需分别设置 `CAMPUS_AI_ENABLED=1`、`CAMPUS_AI_APPID`、`CAMPUS_AI_ENDPOINT`（服务端信任的完整 HTTPS chat/completions 地址，不是 API 根路径，不带 query）、`CAMPUS_AI_KEY`、`CAMPUS_AI_MODEL`。只从微信运行时 APPID/OPENID 派生配额主体。选支持 OpenAI chat/completions 和 base64 data URL 视觉输入的模型；未配置直接 CONFIG，不降级为虚构结果。
4. 供应商配置硬预算，云函数执行超时应大于 10 秒（例如 20 秒）。模型请求最多 10 秒、4096 输出 token、64 KiB 响应，不跟随重定向。截图解码后最多 1 MiB，单边不超过8192像素，最多1600万像素；仅检查类型和尺寸头，不代替解码器。资料不写入日志、配额文档或数据库。供应商与云平台自身的数据留存需另行审核。
5. 客户端在“设置 → AI 连接与自检”保存云环境 ID 和开关；`miniprogram/config.js` 仅作默认值，不含 endpoint 或密钥。停用时先将云端 `CAMPUS_AI_ENABLED` 置 0，再关客户端开关。不要把客户端开关当作权限控制。
6. 离线验证 `node --test tests/campus-agent.test.cjs tests/campus-ai.test.cjs`。部署后用已同意的非敏感样本做真实视觉识别/出处/额度冒烟验证；离线测试不证明供应商可用。

错误码：`DISABLED`（客户端）、`CONFIG`、`AUTH`、`INPUT`、`LIMIT`、`FORMAT`、`UNAVAILABLE`。调用不会自动重试，避免重复扣额。
