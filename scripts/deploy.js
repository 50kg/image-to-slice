const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const readline = require("node:readline");

const ROOT = path.resolve(__dirname, "..");
const HOST = "127.0.0.1";
const PORT = 18787;
const HEALTH_URL = `http://${HOST}:${PORT}/health`;
const BUILD_ARTIFACTS = [
  path.join("dist", "code.js"),
  path.join("dist", "ui.html"),
  path.join("dist", "figma-sim.js")
];
const BUILD_INPUTS = [
  "src",
  path.join("scripts", "build-ui-html.js"),
  "vite.ui.config.js",
  "vite.plugin-main.config.js",
  "vite.figma-sim.config.js"
];

const flags = new Set(process.argv.slice(2));

function log(message = "") {
  console.log(message);
}

function fail(message, hints = []) {
  log("");
  log(`[失败] ${message}`);
  for (const hint of hints) log(`       ${hint}`);
  process.exit(1);
}

function parseVersion(value) {
  return String(value)
    .replace(/^[^0-9]*/, "")
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0);
}

function compareVersions(left, right) {
  const a = parseVersion(left);
  const b = parseVersion(right);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const diff = (a[index] || 0) - (b[index] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function readEnginesNode() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
    return pkg.engines?.node || ">=20.19.0";
  } catch {
    return ">=20.19.0";
  }
}

function ensureNodeVersion() {
  const required = readEnginesNode();
  if (compareVersions(process.versions.node, required) < 0) {
    fail(`当前 Node.js 版本过低：v${process.versions.node}，需要 ${required}。`, [
      "请升级 Node.js 后重新运行本脚本：https://nodejs.org/"
    ]);
  }
}

function commandExists(command) {
  const result = spawnSync(`${command} --version`, { stdio: "ignore", shell: true });
  return result.status === 0;
}

function ensureNpm() {
  if (!commandExists("npm")) {
    fail("未检测到 npm。", [
      "npm 通常会随 Node.js 一起安装，请重新安装 Node.js 后重试。",
      "下载地址：https://nodejs.org/"
    ]);
  }
}

function runStep(label, commandLine) {
  log(`> ${label}`);
  const result = spawnSync(commandLine, { cwd: ROOT, stdio: "inherit", shell: true });
  if (result.status !== 0) {
    fail(`${label} 执行失败。`, [
      "请检查上方错误信息后重试。",
      "常见原因：网络异常、Node.js 版本过低、项目目录没有写入权限。"
    ]);
  }
}

function installDependencies() {
  log("");
  log("正在安装或检查项目依赖...");
  runStep("npm install", "npm install --include=dev --no-audit --no-fund");
  log("依赖已准备好。");
}

function newestMtime(target) {
  const stat = fs.statSync(target);
  if (stat.isFile()) return stat.mtimeMs;
  let newest = 0;
  for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist" || entry.name.startsWith(".")) continue;
    newest = Math.max(newest, newestMtime(path.join(target, entry.name)));
  }
  return newest;
}

function needsBuild() {
  let oldestArtifact = Number.POSITIVE_INFINITY;
  for (const artifact of BUILD_ARTIFACTS) {
    const target = path.join(ROOT, artifact);
    if (!fs.existsSync(target)) return true;
    oldestArtifact = Math.min(oldestArtifact, fs.statSync(target).mtimeMs);
  }
  let newestSource = 0;
  for (const input of BUILD_INPUTS) {
    const target = path.join(ROOT, input);
    if (fs.existsSync(target)) newestSource = Math.max(newestSource, newestMtime(target));
  }
  return newestSource > oldestArtifact;
}

function buildPlugin() {
  log("");
  if (!needsBuild()) {
    log("构建产物已是最新，跳过构建。");
    return;
  }
  log("正在构建插件产物（dist/code.js、dist/ui.html）...");
  runStep("npm run build", "npm run build");
  const missing = BUILD_ARTIFACTS.filter((artifact) => !fs.existsSync(path.join(ROOT, artifact)));
  if (missing.length > 0) {
    fail(`构建完成但缺少产物：${missing.join("、")}。`);
  }
  log("构建完成。");
}

function playwrightBrowsersDir() {
  if (process.env.PLAYWRIGHT_BROWSERS_PATH) return process.env.PLAYWRIGHT_BROWSERS_PATH;
  const home = os.homedir();
  if (process.platform === "win32") {
    return path.join(process.env.LOCALAPPDATA || path.join(home, "AppData", "Local"), "ms-playwright");
  }
  if (process.platform === "darwin") return path.join(home, "Library", "Caches", "ms-playwright");
  return path.join(home, ".cache", "ms-playwright");
}

function hasChromium() {
  const directory = playwrightBrowsersDir();
  try {
    return fs.readdirSync(directory).some((name) => name.startsWith("chromium"));
  } catch {
    return false;
  }
}

function askYesNo(question, defaultValue) {
  if (!process.stdin.isTTY) return Promise.resolve(defaultValue);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(`${question} `, (answer) => {
      rl.close();
      const value = answer.trim().toLowerCase();
      if (!value) {
        resolve(defaultValue);
        return;
      }
      resolve(value === "y" || value === "yes" || value === "是");
    });
  });
}

async function ensureBrowser() {
  if (flags.has("--skip-browser") || hasChromium()) return;
  log("");
  log("检测到缺少 Playwright Chromium 浏览器（约 190MB）。");
  log("缺少它时，「高保真抓取 / 可编辑预览」相关功能不可用。");
  const shouldInstall = await askYesNo("现在安装吗？[Y/n]", true);
  if (!shouldInstall) {
    log("已跳过浏览器安装，插件的基础功能不受影响。");
    return;
  }
  const result = spawnSync("npx playwright install chromium", {
    cwd: ROOT,
    stdio: "inherit",
    shell: true
  });
  if (result.status !== 0) {
    log("浏览器安装失败，可稍后手动执行：npx playwright install chromium");
  }
}

function checkHealth(timeoutMs = 1500) {
  return new Promise((resolve) => {
    const request = http.get(HEALTH_URL, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { body += chunk; });
      response.on("end", () => {
        resolve(response.statusCode === 200 && body.includes("\"ok\":true"));
      });
    });
    request.setTimeout(timeoutMs, () => {
      request.destroy();
      resolve(false);
    });
    request.on("error", () => resolve(false));
  });
}

function probePort(timeoutMs = 800) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: HOST, port: PORT });
    const finish = (occupied) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(occupied);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
  });
}

function printPortHints() {
  log("");
  log(`[失败] 端口 ${PORT} 已被其他程序占用，本地服务无法启动。`);
  log("       请先停止占用该端口的程序，再重新运行本脚本：");
  if (process.platform === "win32") {
    log(`       netstat -ano | findstr :${PORT}`);
    log("       taskkill /PID <上一步查到的进程号> /F");
  } else {
    log(`       lsof -ti tcp:${PORT} | xargs kill`);
  }
}

function fetchModelConfigCount() {
  return new Promise((resolve) => {
    const request = http.get(`http://${HOST}:${PORT}/api/model-configs`, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { body += chunk; });
      response.on("end", () => {
        try {
          const data = JSON.parse(body);
          resolve(Array.isArray(data.modelConfigs) ? data.modelConfigs.length : 0);
        } catch {
          resolve(0);
        }
      });
    });
    request.setTimeout(2000, () => {
      request.destroy();
      resolve(0);
    });
    request.on("error", () => resolve(0));
  });
}

function printSuccess(modelCount, alreadyRunning = false) {
  log("");
  log("===================================");
  log(alreadyRunning ? "部署完成，本地服务已在运行。" : "部署完成，本地服务已启动。");
  log(`服务地址：http://${HOST}:${PORT}`);
  log("===================================");
  log("");
  log("接下来：");
  log("1. 保持本窗口开启，使用 Figma 插件期间不要关闭。");
  log("2. Figma 菜单 → Plugins → Development → Import plugin from manifest...");
  log(`   选择：${path.join(ROOT, "manifest.json")}`);
  log("3. 插件内打开「设置」，配置图片理解 / 图片生成 / 图片修补模型 API。");
  if (modelCount > 0) {
    log(`   当前已配置 ${modelCount} 个模型 API。`);
  } else {
    log("   当前还没有配置任何模型 API，AI 相关功能需要先配置才能使用。");
  }
  if (!hasChromium()) {
    log("提示：未安装 Playwright Chromium，「高保真抓取 / 可编辑预览」不可用；");
    log("      重新运行本脚本并选择安装，或执行 npx playwright install chromium。");
  }
  log("");
  log("停止服务：在本窗口按 Ctrl+C。");
  log("");
}

async function startServer() {
  log("正在启动本地 API 服务...");
  const child = spawn("npm run api", { cwd: ROOT, stdio: "inherit", shell: true });

  const deadline = Date.now() + 30000;
  let healthy = false;
  while (Date.now() < deadline) {
    if (await checkHealth()) {
      healthy = true;
      break;
    }
    if (child.exitCode !== null) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  if (!healthy) {
    child.kill();
    fail("本地服务启动超时。", ["请检查上方日志中的错误信息后重试。"]);
  }

  printSuccess(await fetchModelConfigCount());

  await new Promise((resolve) => {
    child.on("exit", (code) => {
      log("");
      log("本地服务已停止。");
      resolve(code || 0);
    });
    const stopChild = () => {
      try {
        child.kill("SIGINT");
      } catch {
        // 控制台已把信号转发给子进程。
      }
    };
    process.on("SIGINT", stopChild);
    process.on("SIGTERM", stopChild);
  });
}

async function main() {
  if (flags.has("--help") || flags.has("-h")) {
    log("用法：一键部署环境（Node.js 脚本）");
    log("  --skip-browser  跳过 Playwright Chromium 安装检查");
    log("  --help          显示帮助");
    return;
  }

  log("Image To Slice - 一键部署环境");
  log("-----------------------------------");
  log(`Node.js 版本：v${process.versions.node}`);
  ensureNodeVersion();
  ensureNpm();

  installDependencies();
  buildPlugin();
  await ensureBrowser();

  log("");
  if (await checkHealth()) {
    log("本地服务已在运行，无需重复启动。");
    printSuccess(await fetchModelConfigCount(), true);
    return;
  }
  if (await probePort()) {
    printPortHints();
    process.exit(1);
  }

  await startServer();
}

main().catch((error) => {
  fail(error?.message || String(error));
});
