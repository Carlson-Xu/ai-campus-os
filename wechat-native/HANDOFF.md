# 原型交接：后面在哪里补、补什么

当前交付是**可导入的微信原生工程**，不是已上线服务。此版按要求停止外部联调，不要求现在测试，不代开云服务，不用演示数据冒充真实群消息或模型输出。

| 功能及实际状态 | 修改位置 | 取得条件后补什么 / 验收标准 |
|---|---|---|
| PDF 课表：已有文件选择、私有服务客户端、文字/表格解析、候选编辑与确认写入；未部署。当前上限 64 KiB，不处理扫描课表 OCR | [页面](miniprogram/pages/pdf-import/index.js)、[传输](miniprogram/core/pdf-client.js)、[解析](services/pdf-import/extract.py)、[服务入口](services/pdf-import/server.py) | 按 [Dockerfile](services/pdf-import/Dockerfile) 将服务部署至自己 AppID 的私有微信云托管，设置 cloudEnv 和 pdfService；关闭公网直入，不信任外部伪造的身份头。用[合成样例](services/pdf-import/demo-timetable.pdf)与脱敏的本校原件，检查星期、单双周、节次、教师、地点。新校版式扩展解析器；扫描件要另接逐页 OCR。超大文件需改为授权的私有上传+异步提取，不能只调大客户端阈值。 |
| 学习通/微信群：**真实接入仅保留设计**；打开「消息来源」自动消费一条固定演示事件；重复打开不重复写入 | [渠道注册表](miniprogram/core/channels.js)、[授权架构](CHANNELS.md)、[收件箱](miniprogram/pages/inbox/index.js) | 先确认学校/平台有适用的官方事件能力并取得授权，再新增服务端绑定、验签回调、队列、按用户幂等消费、增量同步及撤销。验收同一事件重复投递只产生一条、撤权后不再接收。普通微信群无官方能力时保持未接入，不用模拟登录代替。 |
| 截图 OCR、AI 分类、任务分析：有客户端、提示词、服务端网关及返回值校验；未配置真实供应商 | [客户端开关](miniprogram/config.js)、[五种提示词](cloudfunctions/campusAgent/service.js)、[结果约束](cloudfunctions/campusAgent/schema.js)、[部署步骤](CAMPUS_AGENT.md)、[截图说明](CAPTURE.md) | 开云开发及私有配额集合；在云函数环境设置 AppID、支持图片输入的模型、HTTPS endpoint 和服务端 key，再开 enableAI。用一张非敏感截图验证“识字→保存来源→入箱”，另测取消、超时不生成任务。分类类别可由 AI 给出，当前课程 ID 由本地明确匹配，未命中或多解需人工处理。不是训练好的专属大模型。 |
| 个性化排程：询问偏好后，本机计算可行时间方案；可选模型比较方案、解释选择，不能杜撰时间段 | [计划页面](miniprogram/pages/planner/index.js)、[偏好与方案说明](SMART_PLAN.md) | 先补真实模型配置，再用同一套课表分别测试临期优先与高优先级、不同段长和休息时间。单日页仍可快速试算；新「跨日计划」与 Markdown 长期档案支持习惯、具体课次许可和临时急事。见[本版使用说明](PERSONAL_ASSISTANT.md)。 |
| 复习及资料提醒：可从带出处的摘录检索或生成候选。小型 UTF-8 TXT 本机按行索引；小型文字 PDF 依赖上述服务。云端问答、提纲和提醒提取待接模型 | [资料入口](miniprogram/pages/files/index.js)、[摘录索引](miniprogram/core/material-index.js)、[复习与提醒](STUDY_REMINDERS.md) | 用相同文件分别问有依据、无依据的问题；核对逐字引文及页/行位置。遇“下周五”须补问，不得凭空生成日期。PPT、复杂扫描课件需另补内容提取，不宣称已通读所有附件。 |
| 通知送达：已确认的资料提醒能在首页/提醒页看到，**不是手机后台推送** | [提醒逻辑](miniprogram/core/reminders.js)、[首页读取](miniprogram/core/overview.js) | 取得合适的微信订阅消息模板后，另加前台订阅授权、服务端时区/定时队列、发送幂等、撤销和送达状态。必须真实测到微信消息才可以表述为“已推送”。 |
| 真机体验与发布：尚无 AppID、体验码、真机验收 | [项目配置](project.config.json)、[验证记录](VERIFICATION.md) | 用有权限的真实 AppID 替换占位、扫码预览、补隐私指引、分安卓/iOS 验证。不得把本地预编译当成已上传。 |

## 建议的汇报路径（无需冒充在线服务）

设置学期并录一门「数据库」→ 打开「消息来源」两次 → 展示只有一条**演示**通知及其课程归档 → 核对截止、估时并确认 → 在计划页回答可用时段、单段时长、休息偏好 → 查看两种偏好对结果的影响，确认后首页才出现计划。另选小型 TXT 展示引用行号和提醒候选。需要云端的环节展示接口与待配置条件，不用固定文本替代真实响应。

PDF 技术参考：[pdfplumber](https://github.com/jsvine/pdfplumber)（MIT，已有文字/坐标和表格时适用，项目依赖版本见 [requirements](services/pdf-import/requirements.txt)）；[高校课表 PDF 导入实例](https://github.com/biofade/sjtu-course-schedule)用于了解单校格式和复核流程，本项目未据此承诺兼容所有学校。未接入任何教务登录脚本。
