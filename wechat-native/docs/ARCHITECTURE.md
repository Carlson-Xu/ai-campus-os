# 技术架构与数据流

## 为什么本机优先

日历约束、任务剩余时间与用户明确授权才是排程的依据。模型只提供结构化候选或解释，即便更换供应商、超时或没有密钥，课表、任务与已确认计划仍可使用。本机存储按微信环境隔离，不是跨设备数据库。

| 层 | 入口 | 数据流与故障边界 |
| --- | --- | --- |
| 微信页面 | [`app.json`](../miniprogram/app.json)、[`pages`](../miniprogram/pages/) | 页面显示读取结果；待确认候选和正式记录分开；用户确认后才调用写入。 |
| 课表与排程 | [`schedule.js`](../miniprogram/core/schedule.js)、[`adaptive-plan.js`](../miniprogram/core/adaptive-plan.js) | 展开真实课次，再叠加睡眠、禁止时段及固定安排。跨日提交重读状态，核对预览是否仍有效。课内许可绑定具体课次与范围，不让课程从课表消失。 |
| 学习记忆 | [`learning-profile.js`](../miniprogram/core/learning-profile.js) | Markdown 原文作为用户所有的数据；只有明确格式的规则进入本地算法，普通文字不作为指令。模型最多读取用户单次选择的片段。 |
| 通知与来源 | [`channels.js`](../miniprogram/core/channels.js)、[`notices.js`](../miniprogram/core/notices.js) | 先保护来源和原文，再去重、归类、生成候选；人工确认后进入任务。外部渠道的授权架构另见[渠道说明](../CHANNELS.md)。 |
| 数据管理 | [`store.js`](../miniprogram/core/store.js)、[`backup.js`](../miniprogram/core/backup.js) | 本机持久化、恢复与兼容性校验；附件是设备私有文件，记录备份不等于附件备份。 |
| 可选模型 | [`agent-api.js`](../miniprogram/core/agent-api.js)、[`campusAgent`](../cloudfunctions/campusAgent/) | 微信身份校验、事务配额、版本化提示词及结构校验。密钥不下发。失败不让未确认结果进入业务数据。 |
| 可选 PDF / 快照 | [`pdf-client.js`](../miniprogram/core/pdf-client.js)、[`campusSync`](../cloudfunctions/campusSync/) | 私有 PDF 容器只在用户同意时处理；云备份为手动快照，不是实时同步，不上传私人 Markdown 和附件。 |

## 验收原则

用固定案例分别验证四件事：**本地规则是否正确、微信页面是否可操作、云服务是否可用、真机是否表现一致**。离线测试证明不了微信权限和线上模型，模拟器也不能替代安卓/iOS 文件接口验证。具体操作见[手动验收](TESTING.md)和[已有验证证据](../VERIFICATION.md)。
