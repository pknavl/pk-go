// The shared components in frontend/src/components/ui.tsx are the one place these are styled.
const sharedUi = {
  files: ["frontend/src/**/*.tsx", "src/**/*.tsx"],
  excludedFiles: ["**/components/ui.tsx", "**/components/catalyst/**"],
  rules: {
    "no-restricted-imports": [
      "error",
      { patterns: [{ group: ["**/catalyst/dialog"], message: "Use FormDialog or InfoDialog." }] }
    ],
    "no-restricted-syntax": [
      "error",
      {
        selector: "JSXOpeningElement[name.name='Button'] > JSXAttribute[name.name='plain']",
        message: "Use RowButton for a row's action, or IconButton for an icon alone."
      }
    ]
  }
};
// Signing in is a single form whose lesser choices read as links.
const signIn = {
  files: ["**/pages/SignInPage.tsx"],
  rules: { "no-restricted-syntax": "off" }
};

module.exports = {
  root: true,
  env: {
    es2022: true,
    node: true,
    browser: true
  },
  parser: "@typescript-eslint/parser",
  plugins: ["@typescript-eslint"],
  extends: ["eslint:recommended", "plugin:@typescript-eslint/recommended"],
  ignorePatterns: [
    "dist/",
    "coverage/",
    ".serverless/",
    "node_modules/",
    "frontend/src/generated/"
  ],
  rules: {
    "@typescript-eslint/no-explicit-any": "off"
  },
  overrides: [
    sharedUi,
    signIn,
    {
      // Vendored from the Tailwind Plus Catalyst kit; kept as shipped.
      files: ["frontend/src/components/catalyst/**", "website/src/components/catalyst/**"],
      rules: { "prefer-const": "off" }
    }
  ]
};
