const config = require("./config");
const connection = require("./core/ai-connection");
App({
  globalData: { aiEnabled: false, cloudReady: false, aiConfigError: "" },
  onLaunch() {
    try {
      connection.load(wx);
    } catch (e) {
      this.globalData.aiConfigError = e.message;
    }
    const ai = connection.current(),
      env = config.cloudEnv || ai.cloudEnv;
    if (env && wx.cloud) {
      try {
        wx.cloud.init({ env, traceUser: false });
        this.globalData.cloudReady = true;
        this.globalData.aiEnabled = ai.enabled;
      } catch (_) {
        this.globalData.aiEnabled = false;
      }
    }
  },
});
