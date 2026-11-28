"use strict";
const config = require("../config");
const KEY = "ai-campus:connection:v1";
let override = null;
const envValid = (value) =>
  typeof value === "string" &&
  (value === "" || /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(value));
function current() {
  return override
    ? { ...override }
    : { cloudEnv: config.cloudEnv || "", enabled: config.enableAI === true };
}
function validate(value) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).length !== 3 ||
    value.version !== 1 ||
    typeof value.enabled !== "boolean" ||
    !envValid(value.cloudEnv) ||
    (value.enabled && !value.cloudEnv)
  )
    throw Error("AI 连接配置无效，请重新填写云环境 ID 并保存。");
  return { cloudEnv: value.cloudEnv, enabled: value.enabled };
}
function load(api) {
  try {
    const raw = api.getStorageSync(KEY);
    override =
      raw === "" || raw === undefined || raw === null
        ? null
        : validate(typeof raw === "string" ? JSON.parse(raw) : raw);
    return current();
  } catch (_) {
    override = { cloudEnv: "", enabled: false };
    throw Error("AI 连接配置无法读取，已暂停 AI；学习记录未修改。");
  }
}
function save(api, cloudEnv, enabled) {
  const value = {
    version: 1,
    cloudEnv: typeof cloudEnv === "string" ? cloudEnv.trim() : cloudEnv,
    enabled,
  };
  const next = validate(value);
  // Publish the runtime choice only after durable storage succeeds.
  api.setStorageSync(KEY, JSON.stringify(value));
  override = next;
  return current();
}
function reset(api) {
  api.removeStorageSync(KEY);
  override = null;
}
module.exports = { KEY, current, load, save, reset, envValid };
