/**
 * react-native-reanimated / react-native-worklets are installed only as
 * expo-router's optional peers; Kryvex never imports them (expo-router's
 * native Stack doesn't either). Excluding them from autolinking keeps their
 * C++ out of the Android build: it adds size, and pnpm's long store paths
 * push their CMake object paths past Windows' limits ("build.ninja still
 * dirty"). Remove these entries if the app ever adopts Reanimated.
 */
module.exports = {
  dependencies: {
    "react-native-reanimated": { platforms: { android: null, ios: null } },
    "react-native-worklets": { platforms: { android: null, ios: null } },
  },
};
