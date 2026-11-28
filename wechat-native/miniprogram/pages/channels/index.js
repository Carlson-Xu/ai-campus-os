const store=require('../../core/store')
const channels=require('../../core/channels')
Page({
  data:{channels:channels.catalog,feedback:'',noticeId:'',error:''},
  onShow(){try{let r;store.update(s=>{r=channels.pullDemo(s,store.id)});this.setData({noticeId:r.noticeIds[0],feedback:r.added?'1 条本地演示通知已自动入箱。':'演示通知已在收件箱，未重复导入。',error:''})}catch(e){this.setData({noticeId:'',error:e.message})}},
  open(){if(this.data.noticeId)wx.navigateTo({url:'/pages/inbox/index?noticeId='+encodeURIComponent(this.data.noticeId)})}
})
