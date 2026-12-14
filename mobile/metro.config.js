// Learn more: https://docs.expo.dev/guides/customizing-metro/
const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
// ../shared holds code used by both the website and this app (money maths, categories, API types).
config.watchFolders = [...(config.watchFolders ?? []), path.resolve(__dirname, "../shared")];
module.exports = config;
