export default {
  extends: ["stylelint-config-standard"],
  ignoreFiles: [
    ".claude/**",
    ".muse/worktrees/**",
    ".worktrees/**",
    "prototype/**",
    "**/node_modules/**",
    "**/gen/**",
    "**/dist/**",
    "**/.cache/**",
    "**/.spec-cache/**",
    "**/.alchemy/**",
    "**/.wrangler/**",
    "**/generated/**",
    "**/storybook-static/**",
  ],
  rules: {
    "at-rule-no-unknown": [true, { ignoreAtRules: ["source", "theme", "custom-variant"] }],
    "import-notation": "string",
    "at-rule-empty-line-before": [
      "always",
      {
        except: ["blockless-after-same-name-blockless", "first-nested"],
        ignore: ["after-comment"],
        ignoreAtRules: ["source", "theme", "custom-variant"],
      },
    ],
  },
};
