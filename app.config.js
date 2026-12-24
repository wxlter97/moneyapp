const { withAppDelegate, withEntitlementsPlist, withXcodeProject } = require('expo/config-plugins');

/** El equipo gratuito de Apple no puede firmar push, y expo-notifications agrega
 * ese permiso siempre (aunque no esté en `plugins`). */
const withoutPush = (config) =>
  withEntitlementsPlist(config, (c) => {
    delete c.modResults['aps-environment'];
    return c;
  });

/** La app y los widgets se pasan datos por un grupo: Xcode sólo lo da de alta en la
 * cuenta si el proyecto lo pide (como opción de `xcodebuild` no tiene efecto). */
const withRegisteredAppGroup = (config) =>
  withXcodeProject(config, (c) => {
    for (const item of Object.values(c.modResults.pbxXCBuildConfigurationSection())) {
      if (item.buildSettings) item.buildSettings.REGISTER_APP_GROUPS = 'YES';
    }
    return c;
  });

/** Los botones de los avisos se atienden sin abrir la app: hay que escucharlos desde
 * que arranca (ver `NoticeButtons` en `native/PaymentShortcut.swift`). */
const withNoticeButtons = (config) =>
  withAppDelegate(config, (c) => {
    const anchor = 'return super.application(application, didFinishLaunchingWithOptions: launchOptions)';
    if (!c.modResults.contents.includes(anchor)) {
      throw new Error('Cambió la plantilla de AppDelegate: revisá withNoticeButtons en app.config.js.');
    }
    c.modResults.contents = c.modResults.contents.replace(anchor, `NoticeButtons.start()\n    ${anchor}`);
    return c;
  });

/**
 * La configuración es `app.json`. `APP_VARIANT=prueba` arma la versión que se
 * instala en un iPhone con una cuenta gratuita: sin push y con otro id, para no
 * ocupar el de la app definitiva.
 */
module.exports = ({ config }) => {
  const plugins = [withNoticeButtons, ...config.plugins];
  if (process.env.APP_VARIANT !== 'prueba') return { ...config, plugins };
  const id = `${config.ios.bundleIdentifier}.prueba`;
  return {
    ...config,
    ios: { ...config.ios, bundleIdentifier: id, appleTeamId: process.env.APPLE_TEAM_ID },
    // Los mods corren del último al primero: va primero para borrar al final.
    plugins: [withoutPush, withRegisteredAppGroup, ...plugins],
  };
};
