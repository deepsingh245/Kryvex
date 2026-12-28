/**
 * Local Expo config plugin: lets the Android native build run on Windows
 * from this pnpm monorepo (`npx expo prebuild` re-applies it).
 *
 * pnpm keeps native libraries under long `node_modules/.pnpm/<name>_<hash>`
 * paths. Codegen sources and CMake object files under those paths exceed
 * 260 characters, which the SDK's default CMake 3.22.1 ships a Ninja (1.10)
 * that cannot handle ("Filename longer than 260 characters" / "build.ninja
 * still dirty"). On Windows only, this:
 *  - pins the SDK CMake package to 3.31.6, whose Ninja is long-path aware
 *    (needs Windows LongPathsEnabled=1); AGP downloads it from the SDK
 *    repository on first use, like the NDK;
 *  - moves each module's CMake staging folder to a short root, keeping
 *    object paths short for the compiler too.
 * macOS/Linux builds are unchanged.
 */
const {
  withAppBuildGradle,
  withProjectBuildGradle,
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- Expo config plugins load as CommonJS
} = require("expo/config-plugins");

const MARKER = "// kryvex: Windows native build fixes";
const CMAKE_VERSION = "3.31.6";

// Library modules: configured from the root script while they evaluate.
const ROOT_SNIPPET = `
${MARKER}
if (System.getProperty("os.name").toLowerCase().contains("windows")) {
  def kxCxxRoot = System.getenv("KRYVEX_CXX_ROOT") ?: "C:/kx"
  subprojects { sub ->
    sub.pluginManager.withPlugin("com.android.library") {
      if (!sub.state.executed) {
        sub.android.externalNativeBuild.cmake.version = "${CMAKE_VERSION}"
        sub.android.externalNativeBuild.cmake.buildStagingDirectory =
          new File(kxCxxRoot, Integer.toHexString(sub.path.hashCode()))
      }
    }
  }
}
`;

// The app module is evaluated before the root script's hook can reach it,
// so it is configured inside its own android {} block.
const APP_SNIPPET = `
    ${MARKER}
    if (System.getProperty("os.name").toLowerCase().contains("windows")) {
        externalNativeBuild {
            cmake {
                version "${CMAKE_VERSION}"
                buildStagingDirectory new File(System.getenv("KRYVEX_CXX_ROOT") ?: "C:/kx", "app")
            }
        }
    }
`;

module.exports = function withWindowsNativeBuild(config) {
  config = withProjectBuildGradle(config, (mod) => {
    const contents = mod.modResults.contents;
    if (!contents.includes(MARKER)) {
      mod.modResults.contents = contents + ROOT_SNIPPET;
    }
    return mod;
  });
  return withAppBuildGradle(config, (mod) => {
    const contents = mod.modResults.contents;
    if (!contents.includes(MARKER)) {
      mod.modResults.contents = contents.replace(
        /\nandroid \{\n/,
        (match) => match + APP_SNIPPET,
      );
    }
    return mod;
  });
};
