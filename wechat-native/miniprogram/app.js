const config=require('./config');
App({globalData:{aiEnabled:false,cloudReady:false},onLaunch(){if(config.cloudEnv && wx.cloud){try{wx.cloud.init({env:config.cloudEnv,traceUser:false});this.globalData.cloudReady=true;this.globalData.aiEnabled=config.enableAI===true;}catch(_){this.globalData.aiEnabled=false;}}}});
