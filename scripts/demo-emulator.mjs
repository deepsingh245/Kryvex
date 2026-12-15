import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { connect } from "node:net";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const snapshot = join(root, ".local-emulator", "data");
const project = "demo-kryvex";
const command = process.argv[2];

function run(args, options = {}) {
  return new Promise((resolveRun, reject) => {
    const child = spawn("pnpm", args, {
      cwd: root,
      stdio: "inherit",
      shell: true,
      ...options,
    });
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0
        ? resolveRun()
        : reject(new Error(`Command failed (${code}): pnpm ${args.join(" ")}`)),
    );
  });
}

async function ready(attempts = 120) {
  const ports = [9099, 8080, 9199, 5001];
  const available = (port) =>
    new Promise((resolvePort) => {
      const socket = connect(port, "127.0.0.1");
      socket.once("connect", () => {
        socket.destroy();
        resolvePort(true);
      });
      socket.once("error", () => resolvePort(false));
    });
  for (let attempt = 0; attempt < attempts; attempt++) {
    if ((await Promise.all(ports.map(available))).every(Boolean)) return;
    await new Promise((resolveWait) => setTimeout(resolveWait, 1000));
  }
  throw new Error(
    "The demo emulators are not running on their configured local ports.",
  );
}

async function seed() {
  await run(
    [
      "--filter",
      "@kryvex/auth-tests",
      "exec",
      "vitest",
      "run",
      "demoVault.seed.test.ts",
    ],
    {
      env: { ...process.env, KRYVEX_DEMO_SEED: "true" },
    },
  );
}

async function save() {
  await run([
    "exec",
    "firebase",
    "emulators:export",
    snapshot,
    "--project",
    project,
    "--force",
  ]);
}

async function start() {
  mkdirSync(snapshot, { recursive: true });
  await run(["--filter", "@kryvex/functions", "build"]);
  const args = [
    "exec",
    "firebase",
    "emulators:start",
    "--project",
    project,
    "--only",
    "auth,firestore,storage,functions",
    "--export-on-exit",
    snapshot,
  ];
  if (existsSync(join(snapshot, "firebase-export-metadata.json")))
    args.push("--import", snapshot);
  const child = spawn("pnpm", args, {
    cwd: root,
    stdio: "inherit",
    shell: true,
  });
  const childExit = new Promise((resolveExit, reject) => {
    child.once("error", reject);
    child.once("exit", resolveExit);
  });
  // Ctrl+C reaches both processes in an interactive terminal. Sending the
  // child a second SIGINT aborts Firebase's --export-on-exit clean shutdown.
  process.on("SIGINT", () => {
    console.log("Waiting for the emulator snapshot export to finish...");
  });
  process.on("SIGTERM", () => child.kill("SIGTERM"));
  try {
    await Promise.race([
      ready(),
      childExit.then(() => {
        throw new Error("Firebase emulators exited before becoming ready.");
      }),
    ]);
    await seed();
    await save();
    console.log(
      "Demo vault ready. Start the web app with: npm run dev:emulator",
    );
    await childExit;
  } catch (error) {
    child.kill("SIGTERM");
    throw error;
  }
}

async function reset() {
  await ready(5);
  const resetProcess = spawn(process.execPath, ["scripts/reset-demo.mjs"], {
    cwd: join(root, "firebase", "functions"),
    stdio: "inherit",
    env: {
      ...process.env,
      GCLOUD_PROJECT: project,
      FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
      FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
      STORAGE_EMULATOR_HOST: "http://127.0.0.1:9199",
    },
  });
  await new Promise((resolveReset, reject) => {
    resetProcess.on("error", reject);
    resetProcess.on("exit", (code) =>
      code === 0
        ? resolveReset()
        : reject(new Error(`Demo reset failed (${code}).`)),
    );
  });
  await seed();
  await save();
}

function web() {
  const envFile = join(root, "apps", "web", ".env.emulator");
  const demoEnv = Object.fromEntries(
    readFileSync(envFile, "utf8")
      .split(/\r?\n/)
      .filter((line) => line && !line.startsWith("#"))
      .map((line) => {
        const separator = line.indexOf("=");
        return [line.slice(0, separator), line.slice(separator + 1)];
      }),
  );
  if (
    demoEnv.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== project ||
    demoEnv.NEXT_PUBLIC_USE_FIREBASE_EMULATOR !== "true"
  )
    throw new Error(
      "The test web environment must point to demo-kryvex emulators.",
    );
  return run(["--filter", "@kryvex/web", "dev"], {
    env: { ...process.env, ...demoEnv },
  });
}

try {
  if (command === "start") await start();
  else if (command === "reset") await reset();
  else if (command === "save") {
    await ready(5);
    await save();
  } else if (command === "web") await web();
  else throw new Error("Use start, reset, save, or web.");
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
