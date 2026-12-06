import js from "@eslint/js";
import react from "@eslint-react/eslint-plugin";
import tailwind from "eslint-plugin-better-tailwindcss";
import boundaries from "eslint-plugin-boundaries";
import reactHooks from "eslint-plugin-react-hooks";
import refresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";
import vibelang from "vibelang/eslint";
import { vibestackConfig } from "vibestack/eslint";

export default vibestackConfig({
  root: import.meta.dirname,
  design: "packages/design-system",
  ignores: [
    "prototype/**",
    "gen/**",
    ".cache/**",
    "**/dist/**",
    "**/generated/**",
  ],
  plugins: { js, tseslint, vibelang, react, reactHooks, refresh, boundaries, tailwind },
  extra: [
    {
      files: ["packages/domain/src/**/*.ts", "packages/domain/test/**/*.ts"],
      rules: {
        "boundaries/no-unknown-dependencies": "off",
      },
    },
  ],
});
