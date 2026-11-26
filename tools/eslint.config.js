import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["node_modules/", "dist/", "eslint.config.js"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      // ENGINEERING_STANDARDS §3: no `any` in security-relevant code.
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
);
