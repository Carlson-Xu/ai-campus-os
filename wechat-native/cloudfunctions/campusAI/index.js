'use strict'
const cloud=require('wx-server-sdk')
const {run}=require('./service')
const {reservation}=require('./gateway-runtime')
cloud.init({env:cloud.DYNAMIC_CURRENT_ENV})
const reserve=reservation(cloud.database())
exports.main=async event=>{
  // Older SDKs append a userInfo envelope. It is never an identity source.
  const data={...event};delete data.userInfo
  return run(data,cloud.getWXContext(),process.env,reserve)
}
