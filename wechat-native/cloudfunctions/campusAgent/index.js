'use strict'
const cloud = require('wx-server-sdk')
const {reservation} = require('./gateway-runtime')
const {run} = require('./service')
cloud.init({env:cloud.DYNAMIC_CURRENT_ENV})
const reserve = reservation(cloud.database())
exports.main = event => {
  // SDK-injected metadata is not an identity source.
  const {userInfo,...request}=event || {}
  return run(request,cloud.getWXContext(),process.env,reserve)
}
