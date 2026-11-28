"use strict";
const store = require("../../core/store"),
  backup = require("../../core/backup");
const connection = require("../../core/ai-connection"),
  gateway = require("../../core/agent-api");
const config = require("../../config");
const root = () => wx.env.USER_DATA_PATH;
const temp = () => root() + "/campus-export.json";
const note = (e) => String(e.message || e.errMsg || e);
const missing = (e) => /enoent|no such file|not exist/i.test(note(e));
function clean(all) {
  const fs = wx.getFileSystemManager();
  const remove = (fn) => {
    try {
      fn();
    } catch (e) {
      if (!missing(e)) throw e;
    }
  };
  remove(() => fs.unlinkSync(temp()));
  if (all)
    for (const name of ["materials", "captures"])
      remove(() => fs.rmdirSync(root() + "/" + name, true));
}
Page({
  data: {
    reminders: true,
    broken: false,
    status: "",
    summary: "",
    busy: false,
    mode: "",
    piece: "",
    part: 0,
    parts: 0,
    aiEnv: "",
    aiEnabled: false,
    aiBusy: false,
    aiStatus: "未验证连接",
  },
  onShow() {
    this.refresh();
    this.loadAI();
  },
  onHide() {
    this.cancelAI();
  },
  onUnload() {
    this.cancelAI();
  },
  cancelAI() {
    this.aiEpoch = (this.aiEpoch || 0) + 1;
    if (this.data.aiBusy)
      this.setData({ aiBusy: false, aiStatus: "已取消本页验证，请重新检查。" });
  },
  loadAI() {
    this.cancelAI();
    this.aiDirty = false;
    try {
      const opts = connection.load(wx);
      this.setData({
        aiEnv: opts.cloudEnv,
        aiEnabled: opts.enabled,
        aiStatus: opts.cloudEnv
          ? "本机配置已读取，尚未验证云函数或模型。"
          : "未设置云环境，可继续离线使用。",
      });
    } catch (e) {
      this.setData({ aiEnv: "", aiEnabled: false, aiStatus: e.message });
    }
  },
  aiEnv(e) {
    this.cancelAI();
    this.aiDirty = true;
    this.setData({
      aiEnv: e.detail.value,
      aiStatus: "配置有未保存修改，请先保存。",
    });
  },
  aiToggle(e) {
    this.cancelAI();
    this.aiDirty = true;
    this.setData({
      aiEnabled: e.detail.value === true,
      aiStatus: "开关尚未保存；启用不等于已经连通。",
    });
  },
  saveAI() {
    if (this.data.aiBusy) return;
    let opts;
    try {
      opts = connection.save(wx, this.data.aiEnv, this.data.aiEnabled);
    } catch (e) {
      this.setData({ aiStatus: "配置未保存：" + note(e) });
      return;
    }
    this.aiDirty = false;
    this.aiEpoch = (this.aiEpoch || 0) + 1;
    this.setData({
      aiEnv: opts.cloudEnv,
      aiStatus: opts.enabled
        ? "配置已保存，尚未验证模型。"
        : "配置已保存，AI 已关闭。",
    });
    try {
      if (opts.cloudEnv && wx.cloud && typeof wx.cloud.init === "function")
        wx.cloud.init({
          env: config.cloudEnv || opts.cloudEnv,
          traceUser: false,
        });
    } catch (e) {
      this.setData({
        aiStatus: "配置已保存，但微信云 SDK 初始化失败；尚未验证连接。",
      });
    }
  },
  async runAICheck(token, probe) {
    const before = connection.current();
    try {
      await gateway.checkConnection(probe);
      if (token !== this.aiEpoch) return;
      const now = connection.current();
      if (now.cloudEnv !== before.cloudEnv || now.enabled !== before.enabled)
        throw Error("配置已变更，请重新检查。");
      this.setData({
        aiStatus: probe
          ? "模型试连成功：仅发送了固定测试文本，未发送学习资料。"
          : "云函数身份和模型配置检查通过；尚未调用模型或验证额度数据库。",
      });
    } catch (e) {
      if (token === this.aiEpoch)
        this.setData({
          aiStatus:
            "检查未通过：" +
            note(e) +
            " 请核对云环境、campusAgent 部署、AppID、服务端变量及额度集合。",
        });
    } finally {
      if (token === this.aiEpoch) this.setData({ aiBusy: false });
    }
  },
  checkAI() {
    if (this.data.aiBusy) return;
    if (this.aiDirty) return this.setData({ aiStatus: "请先保存配置。" });
    const token = (this.aiEpoch = (this.aiEpoch || 0) + 1);
    this.setData({
      aiBusy: true,
      aiStatus: "正在检查云函数；不调用模型、不发送学习资料。",
    });
    return this.runAICheck(token, false);
  },
  probeAI() {
    if (this.data.aiBusy) return;
    if (this.aiDirty || !gateway.isEnabled())
      return this.setData({
        aiStatus: "请先保存云环境并启用 AI，再进行模型试连。",
      });
    const token = (this.aiEpoch = (this.aiEpoch || 0) + 1);
    this.setData({ aiBusy: true });
    try {
      wx.showModal({
        title: "进行一次模型试连？",
        content:
          "仅发送固定测试文本，不含课程、任务、通知或资料。将调用所配置模型并占用一次额度，可能产生供应商费用。",
        confirmText: "同意试连",
        success: async (r) => {
          if (token !== this.aiEpoch) return;
          if (!r.confirm) {
            this.setData({ aiBusy: false, aiStatus: "已取消，未调用模型。" });
            return;
          }
          await this.runAICheck(token, true);
        },
        fail: () => {
          if (token === this.aiEpoch)
            this.setData({ aiBusy: false, aiStatus: "未能确认，本次未试连。" });
        },
      });
    } catch (_) {
      this.setData({
        aiBusy: false,
        aiStatus: "未能打开授权确认，本次未试连。",
      });
    }
  },
  refresh() {
    try {
      const s = store.read();
      this.setData({
        reminders: s.settings.reminders !== false,
        broken: false,
        summary: `${s.courses.length} 门课程 · ${s.tasks.length} 项任务 · ${s.excerpts.length} 条摘录`,
      });
    } catch (e) {
      this.setData({ broken: true, summary: "无法读取本地记录，已停止写入。" });
    }
  },
  problem(e) {
    this.setData({ busy: false, status: note(e) });
  },
  profile() {
    wx.navigateTo({
      url: "/pages/profile/index",
      fail: (e) => this.problem(e),
    });
  },
  sync() {
    try {
      wx.navigateTo({ url: "/pages/sync/index", fail: (e) => this.problem(e) });
    } catch (e) {
      this.problem(e);
    }
  },
  toggle(e) {
    try {
      store.update((s) => {
        s.settings.reminders = !!e.detail.value;
      });
      this.setData({ status: "提醒偏好已保存。" });
    } catch (e) {
      this.problem(e);
    }
    this.refresh();
  },
  exportData() {
    if (this.data.busy) return;
    try {
      const raw = this.data.broken,
        value = raw ? store.raw() : backup.encode(store.read());
      if (typeof value !== "string") throw Error("未能取得原始文本。");
      this.out = value;
      this.setData({ busy: true, mode: "", status: "" });
      const fallback = () => {
        this.setData({
          busy: false,
          mode: "export",
          status: "可复制完整文本，或按顺序逐段复制后拼接，不要加入分隔符。",
        });
        this.part(0);
      };
      if (typeof wx.shareFileMessage !== "function") return fallback();
      try {
        wx.getFileSystemManager().writeFileSync(temp(), value, "utf8");
        wx.shareFileMessage({
          filePath: temp(),
          fileName: raw ? "校园原始记录.txt" : "校园学习备份.json",
          success: () => {
            this.out = null;
            this.setData({ busy: false, status: "文件已转交微信。" });
          },
          fail: fallback,
          complete: () => {
            try {
              clean(false);
            } catch (_) {
              this.setData({
                status: "导出临时文件未清理，可在清除本应用数据时移除。",
              });
            }
          },
        });
      } catch (_) {
        fallback();
      }
    } catch (e) {
      this.problem(e);
    }
  },
  part(i) {
    const n = Math.max(1, Math.ceil(this.out.length / 8000));
    i = Math.min(n - 1, Math.max(0, i));
    const boundary = (k) => {
      const pos = k * 8000,
        code = this.out.charCodeAt(pos);
      return code >= 0xdc00 && code <= 0xdfff ? pos - 1 : pos;
    };
    this.setData({
      piece: this.out.slice(boundary(i), boundary(i + 1)),
      part: i + 1,
      parts: n,
    });
  },
  step(e) {
    this.part(this.data.part - 1 + Number(e.currentTarget.dataset.step));
  },
  copy() {
    try {
      wx.setClipboardData({
        data: this.out,
        success: () =>
          this.setData({ status: "完整明文已复制，请保存到可信位置。" }),
        fail: () =>
          this.setData({
            status: "复制未成功，请长按下方文本，按顺序逐段复制。",
          }),
      });
    } catch (_) {
      this.setData({ status: "请长按文本逐段复制。" });
    }
  },
  choose() {
    if (this.data.busy || this.data.broken) return;
    this.out = null;
    this.input = "";
    this.setData({ mode: "", piece: "", status: "", busy: true });
    const fallback = () =>
      this.setData({
        busy: false,
        mode: "paste",
        status: "也可以手动粘贴完整备份，不会自动读剪贴板。",
      });
    try {
      wx.chooseMessageFile({
        count: 1,
        type: "file",
        success: (r) => {
          try {
            const f = r.tempFiles[0],
              fs = wx.getFileSystemManager();
            if (fs.statSync(f.path).size > backup.LIMIT)
              throw Error("文件超过 4 MiB。");
            this.preview(fs.readFileSync(f.path, "utf8"));
          } catch (e) {
            fallback();
            this.problem(e);
          }
        },
        fail: fallback,
      });
    } catch (_) {
      fallback();
    }
  },
  paste() {
    this.input = "";
    this.out = null;
    this.setData({
      mode: "paste",
      status: "请粘贴完整 JSON 备份。",
      piece: "",
    });
  },
  inputText(e) {
    this.input = e.detail.value;
  },
  checkPaste() {
    this.preview(this.input);
  },
  preview(text) {
    try {
      const p = backup.decode(text);
      this.setData({ busy: true, status: "" });
      wx.showModal({
        title: "覆盖本机学习记录？",
        content: `备份含 ${p.courses.length} 门课程、${p.tasks.length} 项任务、${p.excerpts.length} 条摘录。学习记录和提醒设置将被替换。本机附件保留，但解除课程与任务关联。无法撤销。`,
        confirmText: "确认覆盖",
        confirmColor: "#ac3834",
        success: (r) => {
          if (!r.confirm) return;
          try {
            store.replace(backup.restore(text, store.read()));
            this.input = "";
            this.setData({
              mode: "",
              status:
                "已恢复学习记录。备份摘录可在复习页查看，不能打开原附件。",
            });
            this.refresh();
          } catch (e) {
            this.problem(e);
          }
        },
        fail: (e) => this.problem(e),
        complete: () => this.setData({ busy: false }),
      });
    } catch (e) {
      this.problem(e);
    }
  },
  clear() {
    if (this.data.busy) return;
    this.setData({ busy: true });
    try {
      wx.showModal({
        title: "清除本应用数据？",
        content:
          "将清除本机全部学习记录、偏好、资料副本及通知截图，不影响聊天中的原件或其他应用。无法撤销，请先导出。",
        confirmText: "确认清除",
        confirmColor: "#ac3834",
        success: (r) => {
          if (!r.confirm) return;
          try {
            clean(true);
            store.reset();
            connection.reset(wx);
            this.loadAI();
            this.input = "";
            this.out = null;
            this.setData({ mode: "", piece: "", status: "本应用数据已清除。" });
          } catch (e) {
            this.problem(
              Error("清除未完成，部分文件可能已移除；请重试。" + note(e)),
            );
          }
          this.refresh();
        },
        complete: () => this.setData({ busy: false }),
        fail: (e) => this.problem(e),
      });
    } catch (e) {
      this.problem(e);
    }
  },
});
