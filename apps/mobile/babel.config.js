/* eslint-disable @typescript-eslint/no-require-imports -- Babel config is CommonJS */
/**
 * Expo's default preset, plus one narrow transform for @zip.js/zip.js
 * (encrypted .kryvex backups). zip.js contains `await import(codecURI)` for
 * optional external codecs; Hermes can't parse a dynamic import of a
 * variable, which breaks the whole bundle. Kryvex never configures external
 * codecs, so that branch becomes a rejected promise.
 */
const expoPreset = require.resolve("babel-preset-expo", {
  paths: [require.resolve("expo/package.json")],
});

function zipJsDynamicImportToReject({ types: t }) {
  return {
    visitor: {
      CallExpression(path, state) {
        const file = (state.filename || "").replace(/\\/g, "/");
        if (!file.includes("/@zip.js/zip.js/")) return;
        const [arg] = path.node.arguments;
        if (path.node.callee.type !== "Import" || !arg || t.isStringLiteral(arg))
          return;
        path.replaceWith(
          t.callExpression(
            t.memberExpression(t.identifier("Promise"), t.identifier("reject")),
            [
              t.newExpression(t.identifier("Error"), [
                t.stringLiteral("External zip codecs are unavailable on React Native."),
              ]),
            ],
          ),
        );
      },
    },
  };
}

module.exports = function (api) {
  api.cache(true);
  return {
    presets: [expoPreset],
    plugins: [zipJsDynamicImportToReject],
  };
};
