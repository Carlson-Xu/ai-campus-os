import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  // WeChat pages run in wx/CommonJS, not the Next.js browser/React environment.
  globalIgnores([".next/**", "out/**", "next-env.d.ts", "wechat-native/**", ".worktrees/**"]),
]);
