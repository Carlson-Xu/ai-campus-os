'use strict'
const {fail}=require('./gateway-runtime')
const {inputOK,outputOK}=require('./habit-contract')
function validateInput(payload){if(!inputOK(payload))fail('INPUT');return payload}
function validateOutput(response,payload){if(!outputOK(response,payload))fail('FORMAT');return response}
module.exports={validateInput,validateOutput}
