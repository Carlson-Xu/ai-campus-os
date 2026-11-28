# 贡献指南

## 提交问题

在 [Issues](https://github.com/Carlson-Xu/ai-campus-os/issues) 搜索重复问题。新问题写明：分支或 commit、微信开发者工具与基础库版本、模拟器/安卓/iOS、是否启用云服务、最小复现步骤、预期及实际表现。使用合成课表或遮盖个人数据；安全问题不要公开，见 [SECURITY.md](SECURITY.md)。

## 本地开发

1. 拉取 `feature/wechat-native-assistant`。小程序目录的导入步骤见 [README](README.md)；在该目录用 Node.js 22 运行 `node --test`。修改 PDF 时另在 [服务目录](services/pdf-import/)安装隔离环境的依赖并执行 `python -m unittest -v`。这会使用仓库的合成 PDF 和本机临时 HTTP listener，不向真实云端发请求。
2. 页面交互在 `miniprogram/pages`，优先把可测试的规则放在 `miniprogram/core`。新页面要注册在 [app.json](miniprogram/app.json)，验证事件绑定与原生预编译。业务规则测试不代表原生视图能编译。
3. 修改云端契约时同步 [CAMPUS_AGENT.md](CAMPUS_AGENT.md) 与相关客户端回归测试；环境变量只更新 [无密钥模板](deployment/campus-agent.env.example)。修改备份协议要验证旧包恢复、敏感字段投影和云端副本一致。
4. 开 PR 时写明问题、方案、验证命令与真实结果。改 UI 请用合成数据截图并说明设备；未做真机或真实供应商验证要注明。避免夹带旧的网页改动或与任务无关的重构。

## 产品底线

- 原文、候选和已确认事项分开；模型、OCR 和暂未授权的渠道不能冒充正式数据。
- 默认不上传、不过度授权；确认前不写入计划。排程不覆盖固定安排，不把“排进计划”当“任务完成”。
- 不采集账号密码、凭据和未授权群消息。不引入缺少清晰许可的第三方代码、图像或数据。新增依赖需记录用途、许可、版本及测试。
