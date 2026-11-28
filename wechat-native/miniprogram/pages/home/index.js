const store=require('../../core/store');
const {overview}=require('../../core/overview');
const tabs=['courses','tasks'];
const pages=['adaptive','planner','settings','reminders'];
Page({
  data:{ready:false,error:'',pending:0},
  onShow(){this.refresh();this.stopClock();this.clock=setInterval(()=>this.refresh(),60000);},
  onHide(){this.stopClock();},
  onUnload(){this.stopClock();},
  stopClock(){if(this.clock){clearInterval(this.clock);this.clock=null;}},
  refresh(){try{this.setData({...overview(store.read()),ready:true,error:''});}catch(e){this.setData({ready:false,error:e.message||'无法读取数据'});}},
  open(e){const key=e.currentTarget.dataset.page;if(!tabs.includes(key)&&!pages.includes(key))return;wx[tabs.includes(key)?'switchTab':'navigateTo']({url:'/pages/'+key+'/index',fail:()=>wx.showToast({title:'暂时无法打开页面',icon:'none'})});},
  task(){wx.switchTab({url:'/pages/tasks/index',fail:()=>wx.showToast({title:'暂时无法打开待办',icon:'none'})});},
  course(e){const {id}=e.currentTarget.dataset;if(id)wx.navigateTo({url:'/pages/course-detail/index?id='+encodeURIComponent(id)});}
});
