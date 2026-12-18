const { withInfoPlist } = require('expo/config-plugins');

const googleUrlType = 'com.ahinarium.stillme.google-sign-in';
const googleClientIdPattern =
  /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/;

module.exports = ({ config }) => {
  const variant = process.env.APP_VARIANT?.trim() || 'development';
  if (!['development', 'production'].includes(variant)) {
    throw new Error('APP_VARIANT must be development or production.');
  }
  const dev = variant === 'development';
  if (dev) {
    config.name += ' dev';
    config.ios.infoPlist.CFBundleName = config.name;
    config.ios.bundleIdentifier += '.dev';
    config.android.package += '.dev';
    config.scheme = 'stillme-dev';
  }
  config.plugins.push(['expo-dev-client', { addGeneratedScheme: dev }]);

  const iosKey = dev ? 'GOOGLE_IOS_DEV_CLIENT_ID' : 'GOOGLE_IOS_CLIENT_ID';
  const iosClientId = process.env[iosKey]?.trim();
  const webClientId = process.env.GOOGLE_WEB_CLIENT_ID?.trim();

  // Development can use browser OAuth without a native iOS client.
  if (iosClientId || (!dev && webClientId)) {
    if (!googleClientIdPattern.test(iosClientId ?? '')) {
      throw new Error(`Missing or invalid ${iosKey} for ${variant}.`);
    }
    if (!googleClientIdPattern.test(webClientId ?? '')) {
      throw new Error(
        `Missing or invalid GOOGLE_WEB_CLIENT_ID for ${variant}.`,
      );
    }
    if (iosClientId === webClientId) {
      throw new Error(`${iosKey} and GOOGLE_WEB_CLIENT_ID must differ.`);
    }
    if (
      process.env.GOOGLE_IOS_DEV_CLIENT_ID?.trim() ===
      process.env.GOOGLE_IOS_CLIENT_ID?.trim()
    ) {
      throw new Error(
        'Use separate development and production iOS OAuth clients.',
      );
    }
  }

  return withInfoPlist(config, (updated) => {
    const plist = updated.modResults;
    const urlTypes = (plist.CFBundleURLTypes ?? []).filter(
      (type) => type.CFBundleURLName !== googleUrlType,
    );

    if (iosClientId && webClientId) {
      plist.GIDClientID = iosClientId;
      plist.GIDServerClientID = webClientId;
      urlTypes.push({
        CFBundleURLName: googleUrlType,
        CFBundleURLSchemes: [iosClientId.split('.').reverse().join('.')],
      });
    } else {
      delete plist.GIDClientID;
      delete plist.GIDServerClientID;
    }

    plist.CFBundleURLTypes = urlTypes;
    return updated;
  });
};
