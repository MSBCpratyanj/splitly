// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  { ignores: ["dist/*", ".expo/*"] },
  {
    rules: {
      // A web-HTML rule: React Native shows text as written, so "you're" is right and "you&apos;re" would appear literally.
      "react/no-unescaped-entities": "off",
    },
  },
]);
