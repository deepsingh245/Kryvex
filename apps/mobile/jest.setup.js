/* global jest */
// Safe-area hooks throw without a SafeAreaProvider; screens render without
// one in tests, so use the library's own Jest mock (zero insets).
jest.mock(
  "react-native-safe-area-context",
  () =>
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Jest mock factory (CommonJS)
    require("react-native-safe-area-context/jest/mock").default,
);
