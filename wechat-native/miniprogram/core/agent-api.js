const connection = require("./ai-connection");
const messages = {
  DISABLED: "AI 默认关闭，请先配置云环境并启用。",
  INPUT: "资料格式或大小不符合要求。",
  AUTH: "无法验证微信身份。",
  LIMIT: "额度已用尽或操作太快。",
  CONFIG: "云端模型尚未配置。",
  FORMAT: "模型结果未通过校验。",
  UNAVAILABLE: "AI 服务暂不可用。",
};
function error(code) {
  const e = new Error(messages[code]);
  e.code = code;
  return e;
}
function isEnabled() {
  const opts = connection.current();
  return (
    opts.enabled &&
    !!opts.cloudEnv.trim() &&
    typeof wx !== "undefined" &&
    !!wx.cloud &&
    typeof wx.cloud.callFunction === "function"
  );
}
async function invoke(mode, payload, opts) {
  let response;
  try {
    response = await wx.cloud.callFunction({
      name: "campusAgent",
      config: { env: opts.cloudEnv },
      data: { mode, payload },
    });
  } catch (_) {
    throw error("UNAVAILABLE");
  }
  const result = response && response.result;
  if (result && result.error)
    throw error(
      Object.prototype.hasOwnProperty.call(messages, result.error.code)
        ? result.error.code
        : "UNAVAILABLE",
    );
  if (
    !result ||
    !result.data ||
    typeof result.data !== "object" ||
    Array.isArray(result.data)
  )
    throw error("FORMAT");
  return result.data;
}
async function callAgent(mode, payload) {
  if (!isEnabled()) throw error("DISABLED");
  if (!["ocr", "classify", "plan", "review", "remind", "habit"].includes(mode))
    throw error("INPUT");
  return invoke(mode, payload, connection.current());
}
async function checkConnection(probe = false) {
  const opts = connection.current();
  if (
    !opts.cloudEnv ||
    (probe && !opts.enabled) ||
    typeof wx === "undefined" ||
    !wx.cloud ||
    typeof wx.cloud.callFunction !== "function"
  )
    throw error("DISABLED");
  const result = await invoke(probe ? "probe" : "status", {}, opts);
  if (
    result.protocol !== 1 ||
    result.stage !== (probe ? "connected" : "configured") ||
    Object.keys(result).length !== 2
  )
    throw error("FORMAT");
  return result;
}
module.exports = { callAgent, isEnabled, checkConnection };
