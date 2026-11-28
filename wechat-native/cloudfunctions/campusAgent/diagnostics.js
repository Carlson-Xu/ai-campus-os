"use strict";
const { fail, principal, settings } = require("./gateway-runtime");

async function diagnose(event, ctx, env, reserve, upstream) {
  if (
    !event ||
    Object.keys(event).length !== 2 ||
    !["status", "probe"].includes(event.mode) ||
    !event.payload ||
    typeof event.payload !== "object" ||
    Array.isArray(event.payload) ||
    Object.keys(event.payload).length
  )
    fail("INPUT");
  const user = principal(ctx, env);
  const cfg = settings(env, "review");
  // Status verifies identity and server configuration only. No database/model call.
  if (event.mode === "status") return { stage: "configured", protocol: 1 };
  await reserve(user);
  const result = await upstream(
    cfg,
    [
      {
        role: "system",
        content:
          'Connection test. Return exactly the JSON object {"ok":true}. No markdown or additional fields.',
      },
      {
        role: "user",
        content:
          "This is a synthetic connectivity check. No student records are included.",
      },
    ],
    32,
    4096,
  );
  let parsed;
  try {
    parsed = JSON.parse(result);
  } catch (_) {
    fail("FORMAT");
  }
  if (
    !parsed ||
    Array.isArray(parsed) ||
    Object.keys(parsed).length !== 1 ||
    parsed.ok !== true
  )
    fail("FORMAT");
  return { stage: "connected", protocol: 1 };
}
module.exports = { diagnose };
