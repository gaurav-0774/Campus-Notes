import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientDir = path.resolve(__dirname, "..");
const distDir = path.join(clientDir, "dist");

const apiKey = process.env.CAPGO_API_KEY?.trim();
if (!apiKey) {
  console.error(
    "Missing CAPGO_API_KEY environment variable. Set CAPGO_API_KEY before running npm run ota:upload."
  );
  process.exit(1);
}

if (/[\r\n"&|<>^%]/.test(apiKey)) {
  console.error("Invalid CAPGO_API_KEY format.");
  process.exit(1);
}

if (!fs.existsSync(path.join(distDir, "index.html"))) {
  console.error("Missing client/dist/index.html. Run vite build --mode app first.");
  process.exit(1);
}

const extraArgs = process.argv.slice(2);
const cliArgs = [
  "--yes",
  "@capgo/cli@8.132.3",
  "bundle",
  "upload",
  "com.campusnotes.app",
  "--path",
  "./dist",
  "--channel",
  "production",
  "--apikey",
  apiKey,
  ...extraArgs,
];

const command = process.platform === "win32" ? "cmd.exe" : "npx";
const commandArgs =
  process.platform === "win32" ? ["/d", "/s", "/c", "npx", ...cliArgs] : cliArgs;

const result = spawnSync(command, commandArgs, {
  cwd: clientDir,
  stdio: "inherit",
  env: process.env,
});

process.exit(result.status ?? 1);
