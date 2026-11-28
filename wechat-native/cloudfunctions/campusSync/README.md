# campusSync：可选、手动的学习记录快照

未配置时不影响本地功能。此仓库提供实现和 Node mock 测试，不代表云环境、集合或函数已经部署。打开同步页不会调用网络；点击刷新只读元数据，上传、还原、删除均由用户触发并确认。还原不合并且会解除本地资料对课程/任务的关联，不会上传资料内容、摘录、摘录复习提醒、设备路径或截图；还原时保留本机资料、摘录和摘录复习提醒。通知文字（包括用户确认保存的识别文字）属于快照范围。

## 部署与权限（运营者必须完成）

1. 在真实 AppID 对应的微信云开发环境新建集合 `campus_snapshots`。**禁止所有小程序客户端读写**：在集合安全规则选择「自定义」，设置并发布 `{"read":false,"write":false}`（或控制台等效的「仅管理员可读写」）。同目录 `database.rules.json` 为可复制的规则样例，仅上传函数不会发布集合权限。不要使用「仅创建者可读写」或「所有用户可读」。函数通过服务端 SDK 权限访问；小程序不调用数据库 SDK。不要开放 HTTP 触发器或匿名网关。
2. 用开发者工具把完整的 `campusSync` 文件夹上传并部署到同一环境，选择云端安装依赖，使用 Node 18 或更高版本。设置工程使用的云环境并成功初始化 `wx.cloud`；初始化成功不等于函数可用，需在同步页手动刷新验证。服务端只按 [微信云函数上下文](https://developers.weixin.qq.com/miniprogram/dev/wxcloud/guide/functions/userinfo.html) 中的 `OPENID` 派生文档 ID，不信任客户端身份或平台转发的 event.userInfo。快照含个人学习文字，仅授权的云环境管理员可运维；不要记录请求、快照或身份明文。
3. 以两个测试账号分别检查上传、还原、删除，仅能看到各自数据；从客户端 SDK 直接查询/写集合均应被拒绝。两台设备读取同一版本后依次上传，第二台必须提示冲突。此处是部署验收步骤，不是已真机验证声明。

## 严格调用协议

`wx.cloud.callFunction({name:'campusSync',data:...})`；仅接受以下字段，无 owner、文档 ID、任意查询条件或合并模式：

| action | 其他字段 | 含义 |
|---|---|---|
| status | 无 | 返回 `exists,version`；新账户为 false,0 |
| upload | version,snapshot | UTF-8 最多 128 KiB 的 v1 学习记录备份 JSON 字符串；额外拒绝摘录、摘录复习提醒、截图索引、设备路径和内嵌数据 URL |
| download | version | 仅返回该版本的快照 |
| delete | version | 仅清空该版本快照，保留递增版本号以防旧设备复活已删快照 |

成功返回 `ok:true`；错误返回 `ok:false,code`，不回传原始异常或请求。首次创建使用唯一 `_id`，已有文档以 `_id + version` 条件原子更新。断网可能发生在服务端提交之后，请先刷新再决定，客户端不会自动重试覆盖。

## 协议升级

云函数必须自包含。`protocol/backup.js` 和 `protocol/store.js` 是客户端同名模块的部署副本，仅调用 decode/validate；`protocol/policy.js` 对应客户端同步隐私策略。升级备份协议时同步副本并运行 `node --test tests/campus-sync.test.cjs`，测试会校验一致性。唯一运行时外部依赖为微信官方 `wx-server-sdk`，与同工程的其他函数版本一致。
