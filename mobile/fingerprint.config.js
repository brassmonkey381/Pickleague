// The runtime version is the native fingerprint (PKL-083). Two Android-only config values come from EAS environment
// variables and are present on some machines and not others: the Maps SDK key (android.config.googleMaps) and the
// path of google-services.json (android.googleServicesFile; once an absolute builder path, now committed and relative). Left in, the same commit would
// hash differently on the iOS builder, the Android builder and the machine that publishes updates, and updates would
// stop reaching the builds. Both are dropped from the hashed config; the rest of the android section still counts.
/** @type {import('@expo/fingerprint').Config} */
module.exports = {
  fileHookTransform: (source, chunk) => {
    if (source.type !== 'contents' || source.id !== 'expoConfig' || typeof chunk !== 'string') return chunk;
    try {
      const c = JSON.parse(chunk);
      if (c.android) {
        delete c.android.googleServicesFile;
        if (c.android.config) {
          delete c.android.config.googleMaps;
          if (!Object.keys(c.android.config).length) delete c.android.config;
        }
      }
      return JSON.stringify(c);
    } catch {
      return chunk;
    }
  },
};
