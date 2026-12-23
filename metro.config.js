// Learn more: https://docs.expo.dev/guides/customizing-metro/
const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

// NativeWind usa 14 px por `rem` en nativo y la web 16: sin igualarlo, la app del
// iPhone sale toda un 12 % más chica (letra y espacios) que la PWA.
module.exports = withNativeWind(config, { input: './global.css', inlineRem: 16 });
