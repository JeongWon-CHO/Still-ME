const { withInfoPlist } = require('expo/config-plugins');

const googleUrlType = 'com.ahinarium.stillme.google-sign-in';
const googleClientIdPattern =
  /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/;

module.exports = ({ config }) => {
  const iosClientId = process.env.GOOGLE_IOS_CLIENT_ID?.trim();
  const webClientId = process.env.GOOGLE_WEB_CLIENT_ID?.trim();

  if (
    (iosClientId || webClientId) &&
    (!googleClientIdPattern.test(iosClientId ?? '') ||
      !googleClientIdPattern.test(webClientId ?? '') ||
      iosClientId === webClientId)
  ) {
    throw new Error(
      'Set GOOGLE_IOS_CLIENT_ID and GOOGLE_WEB_CLIENT_ID to distinct Google OAuth client IDs.',
    );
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
