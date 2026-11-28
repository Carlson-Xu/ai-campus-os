'use strict'
const cloud = require('wx-server-sdk')
const {makeService,databaseRepo} = require('./service')
cloud.init({env:cloud.DYNAMIC_CURRENT_ENV})
const handle = makeService(databaseRepo(cloud.database()), () => cloud.getWXContext())
exports.main = event => {
  // Some SDK versions attach reserved platform metadata. Never route by it.
  const {userInfo, ...request} = event || {}
  return handle(request)
}
