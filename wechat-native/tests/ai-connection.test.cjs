const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { once } = require("node:events");
const connection = require("../miniprogram/core/ai-connection");
const config = require("../miniprogram/config");
const gateway = require("../miniprogram/core/agent-api");
const store = require("../miniprogram/core/store");
const { run } = require("../cloudfunctions/campusAgent/service");
const { completion } = require("../cloudfunctions/campusAgent/gateway-runtime");
const env = {
  CAMPUS_AI_APPID: "app",
  CAMPUS_AI_ENABLED: "1",
  OPENAI_BASE_URL: "https://fixture.invalid/v1",
  OPENAI_API_KEY: "server-only-fixture",
  OPENAI_MODEL: "test-model",
};
const ctx = { APPID: "app", OPENID: "test-user" };

function device(t) {
  const disk = new Map(),
    calls = [],
    saved = { ...config };
  connection.reset({ removeStorageSync() {} });
  const oldWx = global.wx,
    oldPage = global.Page;
  const api = {
    getStorageSync: (k) => disk.get(k) ?? "",
    setStorageSync: (k, v) => disk.set(k, v),
    removeStorageSync: (k) => disk.delete(k),
    getStorageInfoSync: () => ({ keys: [...disk.keys()] }),
    cloud: {
      init() {},
      async callFunction(request) {
        calls.push(request);
        return {
          result: {
            data: {
              stage: request.data.mode === "probe" ? "connected" : "configured",
              protocol: 1,
            },
          },
        };
      },
    },
  };
  global.wx = api;
  t.after(() => {
    connection.reset(api);
    Object.assign(config, saved);
    if (oldWx === undefined) delete global.wx;
    else global.wx = oldWx;
    if (oldPage === undefined) delete global.Page;
    else global.Page = oldPage;
  });
  return { api, disk, calls };
}
function page(t) {
  const deviceState = device(t);
  let definition;
  const file = require.resolve("../miniprogram/pages/settings/index");
  global.Page = (value) => {
    definition = value;
  };
  delete require.cache[file];
  require(file);
  t.after(() => delete require.cache[file]);
  const p = {
    ...definition,
    data: structuredClone(definition.data),
    setData(delta) {
      Object.assign(this.data, delta);
    },
  };
  p.onShow();
  return { ...deviceState, p };
}

test("connection settings persist only environment/switch, independently of learning records", (t) => {
  const { api, disk } = device(t);
  disk.set(store.KEY, JSON.stringify(store.initial()));
  const original = disk.get(store.KEY);
  connection.save(api, " cloud-test ", true);
  assert.deepEqual(JSON.parse(disk.get(connection.KEY)), {
    version: 1,
    cloudEnv: "cloud-test",
    enabled: true,
  });
  assert.deepEqual(connection.load(api), {
    cloudEnv: "cloud-test",
    enabled: true,
  });
  assert.equal(disk.get(store.KEY), original);
  assert.equal(
    config.cloudEnv,
    "",
    "AI configuration must not reroute PDF/backup environments",
  );
  connection.save(api, "cloud-test", false);
  assert.equal(gateway.isEnabled(), false);
});

test("invalid credentials/URL fields and failed writes cannot replace a valid runtime choice", (t) => {
  const { api, disk } = device(t);
  connection.save(api, "cloud-safe", true);
  for (const value of [
    "https://provider.invalid/v1",
    "env?key=secret",
    "x".repeat(129),
  ])
    assert.throws(() => connection.save(api, value, true));
  const before = disk.get(connection.KEY);
  const write = api.setStorageSync;
  api.setStorageSync = () => {
    throw Error("quota");
  };
  assert.throws(() => connection.save(api, "cloud-new", true));
  assert.equal(connection.current().cloudEnv, "cloud-safe");
  assert.equal(disk.get(connection.KEY), before);
  api.setStorageSync = write;
  disk.set(
    connection.KEY,
    JSON.stringify({
      version: 1,
      cloudEnv: "cloud-safe",
      enabled: true,
      apiKey: "must-not-store",
    }),
  );
  assert.throws(() => connection.load(api));
  assert.equal(connection.current().enabled, false);
  assert.ok(
    disk.get(connection.KEY).includes("must-not-store"),
    "invalid raw configuration is not silently overwritten",
  );
});

test("startup restores local configuration without invoking a model", (t) => {
  const { api, disk, calls } = device(t);
  disk.set(
    connection.KEY,
    JSON.stringify({ version: 1, cloudEnv: "cloud-saved", enabled: true }),
  );
  let app, initialized;
  const oldApp = global.App;
  global.App = (value) => {
    app = value;
  };
  t.after(() => {
    if (oldApp === undefined) delete global.App;
    else global.App = oldApp;
  });
  const file = require.resolve("../miniprogram/app");
  delete require.cache[file];
  require(file);
  t.after(() => delete require.cache[file]);
  api.cloud.init = (options) => {
    initialized = options;
  };
  app.onLaunch();
  assert.deepEqual(initialized, { env: "cloud-saved", traceUser: false });
  assert.equal(calls.length, 0);
  assert.equal(gateway.isEnabled(), true);
});

test("cloud status validates identity/config but never consumes quota or calls provider", async () => {
  let quotas = 0,
    models = 0;
  const result = await run(
    { mode: "status", payload: {} },
    ctx,
    env,
    () => quotas++,
    () => models++,
  );
  assert.deepEqual(result, { data: { stage: "configured", protocol: 1 } });
  assert.equal(quotas, 0);
  assert.equal(models, 0);
  assert.ok(!JSON.stringify(result).includes(env.OPENAI_API_KEY));
  for (const event of [
    { mode: "status", payload: { key: "x" } },
    { mode: "probe", payload: [] },
    { mode: "status", payload: {}, extra: true },
  ])
    assert.equal(
      (
        await run(
          event,
          ctx,
          env,
          () => quotas++,
          () => models++,
        )
      ).error.code,
      "INPUT",
    );
  assert.equal(
    (
      await run(
        { mode: "status", payload: {} },
        { ...ctx, APPID: "other" },
        env,
        () => {},
        () => {},
      )
    ).error.code,
    "AUTH",
  );
  assert.equal(
    (
      await run(
        { mode: "status", payload: {} },
        ctx,
        { ...env, OPENAI_API_KEY: "" },
        () => {},
        () => {},
      )
    ).error.code,
    "CONFIG",
  );
});

test("model probe uses fixed text and quotas, validates output, and redacts failures", async () => {
  let quota = 0,
    called = 0;
  const upstream = (cfg, messages, tokens, bytes) => {
    called++;
    assert.equal(cfg.key, env.OPENAI_API_KEY);
    assert.equal(tokens, 32);
    assert.equal(bytes, 4096);
    assert.ok(messages[1].content.includes("synthetic"));
    return '{"ok":true}';
  };
  assert.deepEqual(
    await run(
      { mode: "probe", payload: {} },
      ctx,
      env,
      () => quota++,
      upstream,
    ),
    { data: { stage: "connected", protocol: 1 } },
  );
  assert.equal(quota, 1);
  assert.equal(called, 1);
  const denied = await run(
    { mode: "probe", payload: {} },
    ctx,
    env,
    () => {
      const e = Error("private");
      e.publicCode = "LIMIT";
      throw e;
    },
    upstream,
  );
  assert.equal(denied.error.code, "LIMIT");
  assert.equal(called, 1);
  for (const value of [
    "not JSON",
    '{"ok":false}',
    '{"ok":true,"secret":"hidden"}',
  ])
    assert.equal(
      (
        await run(
          { mode: "probe", payload: {} },
          ctx,
          env,
          () => {},
          () => value,
        )
      ).error.code,
      "FORMAT",
    );
  const failed = await run(
    { mode: "probe", payload: {} },
    ctx,
    env,
    () => {},
    () => {
      throw Error(env.OPENAI_API_KEY);
    },
  );
  assert.equal(failed.error.code, "UNAVAILABLE");
  assert.ok(!JSON.stringify(failed).includes(env.OPENAI_API_KEY));
});

test("real loopback probe exercises production HTTP path and returns no upstream details", async (t) => {
  const seen = [];
  const server = http.createServer(async (req, res) => {
    let text = "";
    for await (const chunk of req) text += chunk;
    seen.push({
      path: req.url,
      auth: req.headers.authorization,
      body: JSON.parse(text),
    });
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        choices: [
          { finish_reason: "stop", message: { content: '{"ok":true}' } },
        ],
      }),
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const origin = "http://127.0.0.1:" + server.address().port;
  // Only the transport destination is swapped after production HTTPS config validation.
  const result = await run(
    { mode: "probe", payload: {} },
    ctx,
    env,
    async () => {},
    (cfg, ...args) =>
      completion(
        { ...cfg, endpoint: origin + new URL(cfg.endpoint).pathname },
        ...args,
      ),
  );
  assert.deepEqual(result, { data: { stage: "connected", protocol: 1 } });
  assert.equal(seen[0].path, "/v1/chat/completions");
  assert.equal(seen[0].auth, "Bearer " + env.OPENAI_API_KEY);
  assert.equal(seen[0].body.model, "test-model");
  assert.equal(seen[0].body.max_tokens, 32);
  assert.ok(!JSON.stringify(result).includes("fixture"));
});

test("client checks route to saved environment, accept status while disabled, and reject fake replies", async (t) => {
  const { api, calls } = device(t);
  connection.save(api, "cloud-check", false);
  await gateway.checkConnection(false);
  assert.deepEqual(calls[0], {
    name: "campusAgent",
    config: { env: "cloud-check" },
    data: { mode: "status", payload: {} },
  });
  await assert.rejects(gateway.checkConnection(true), { code: "DISABLED" });
  api.cloud.callFunction = async () => ({
    result: { data: { stage: "connected", protocol: 1 } },
  });
  await assert.rejects(gateway.checkConnection(false), { code: "FORMAT" });
});

test("settings distinguish failed writes from saved configuration and SDK/dialog failures", (t) => {
  const { p, api, calls } = page(t);
  connection.save(api, "cloud-old", true);
  p.aiEnv({ detail: { value: "cloud-new" } });
  p.aiToggle({ detail: { value: true } });
  const write = api.setStorageSync;
  api.setStorageSync = () => {
    throw Error("quota");
  };
  p.saveAI();
  assert.match(p.data.aiStatus, /未保存/);
  assert.equal(connection.current().cloudEnv, "cloud-old");
  assert.equal(p.aiDirty, true);
  api.setStorageSync = write;
  api.cloud.init = () => {
    throw Error("unavailable");
  };
  p.saveAI();
  assert.match(p.data.aiStatus, /已保存.*初始化失败/);
  assert.equal(connection.current().cloudEnv, "cloud-new");
  assert.equal(p.aiDirty, false);
  api.showModal = () => {
    throw Error("unavailable");
  };
  p.probeAI();
  assert.equal(p.data.aiBusy, false);
  assert.match(p.data.aiStatus, /本次未试连/);
  assert.equal(calls.length, 0);
});

test("settings require saving, probe confirmation, and ignore responses after leaving", async (t) => {
  const { p, api, calls } = page(t);
  p.aiEnv({ detail: { value: "cloud-ui" } });
  p.aiToggle({ detail: { value: true } });
  await p.checkAI();
  assert.equal(calls.length, 0);
  assert.match(p.data.aiStatus, /先保存/);
  p.saveAI();
  assert.equal(connection.current().cloudEnv, "cloud-ui");
  await p.checkAI();
  assert.equal(calls.length, 1);
  assert.match(p.data.aiStatus, /尚未调用模型/);
  let modal;
  api.showModal = (options) => {
    modal = options;
  };
  p.probeAI();
  assert.match(modal.content, /固定测试文本/);
  await modal.success({ confirm: false });
  assert.equal(calls.length, 1);
  p.probeAI();
  await modal.success({ confirm: true });
  assert.equal(calls.length, 2);
  assert.match(p.data.aiStatus, /模型试连成功/);
  let finish;
  api.cloud.callFunction = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  const pending = p.checkAI();
  p.onHide();
  finish({ result: { data: { stage: "configured", protocol: 1 } } });
  await pending;
  assert.match(p.data.aiStatus, /已取消/);
  assert.equal(p.data.aiBusy, false);
});
