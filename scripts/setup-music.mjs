#!/usr/bin/env node
/**
 * 首次运行时的自动配置：
 * 1. 准备网易云音乐插件（music-plugins/netease）
 * 2. 准备 MusicBridge（vendor/Rhine-Music-Database）
 * 3. 报告酷狗 / QQ 客户端插件是否可用
 * 任何一步失败都只提示，不阻塞启动。
 */
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const root = resolve(import.meta.dirname, "..");
const neteaseRoot = process.env.RHINE_NETEASE_PLUGINS ?? join(root, "music-plugins");
const neteaseDir = join(neteaseRoot, "netease");
const neteaseEntry = join(neteaseDir, "plugin.cjs");
const neteaseUrl =
  "https://github.com/Rhine-Music-Database/Rhine-Plugin-Market/releases/download/v2.0.2/netease-2.1.6.rhineplugin";
const neteaseMirror = "https://plugin.mikequ.top/releases/download/v2.0.2/netease-2.1.6.rhineplugin";
const vendorBridge = join(root, "vendor", "Rhine-Music-Database", "MusicBridge");
const siblingBridge = resolve(root, "..", "Rhine-Music-Database", "MusicBridge");

const ok = (message) => console.log(`  \x1b[32m✓\x1b[0m ${message}`);
const warn = (message) => console.log(`  \x1b[33m!\x1b[0m ${message}`);

const clientDataDirs = () => {
  const name = join("RhineMusicDatabase", "rhine.music.database");
  if (process.platform === "win32") {
    const roaming = process.env.APPDATA ?? join(homedir(), "AppData", "Roaming");
    return [join(roaming, name)];
  }
  if (process.platform === "darwin") {
    return [join(homedir(), "Library", "Application Support", name)];
  }
  return [join(process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share"), name)];
};

const extract = (zip, target) => {
  const runners =
    process.platform === "win32"
      ? [
          ["tar", ["-xf", zip, "-C", target]],
          ["powershell", ["-NoProfile", "-Command", `Expand-Archive -LiteralPath '${zip}' -DestinationPath '${target}' -Force`]],
        ]
      : [
          ["unzip", ["-o", zip, "-d", target]],
          ["tar", ["-xf", zip, "-C", target]],
        ];
  mkdirSync(target, { recursive: true });
  for (const [command, args] of runners) {
    const result = spawnSync(command, args, { stdio: "ignore" });
    if (result.status === 0 && existsSync(join(target, "manifest.json"))) return true;
  }
  return false;
};

const sizeOf = (path) => {
  try {
    return statSync(path).size;
  } catch {
    return 0;
  }
};

const tryCurl = (url, target) => {
  spawnSync("curl", ["-L", "--fail", "--silent", "--show-error", "--max-time", "180", "-o", target, url], {
    stdio: "ignore",
  });
  return sizeOf(target) > 1024 * 1024;
};

const tryPowerShell = (url, target) => {
  if (process.platform !== "win32") return false;
  spawnSync(
    "powershell",
    ["-NoProfile", "-Command", `Invoke-WebRequest -Uri '${url}' -OutFile '${target}' -UseBasicParsing`],
    { stdio: "ignore" },
  );
  return sizeOf(target) > 1024 * 1024;
};

const tryFetch = async (url, target) => {
  try {
    const response = await fetch(url, { redirect: "follow" });
    if (!response.ok) return false;
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length < 1024 * 1024) return false;
    writeFileSync(target, buffer);
    return true;
  } catch {
    return false;
  }
};

const download = async (target) => {
  for (const url of [neteaseUrl, neteaseMirror]) {
    if (tryCurl(url, target) || tryPowerShell(url, target) || (await tryFetch(url, target))) {
      return sizeOf(target);
    }
  }
  throw new Error("下载失败，请检查网络（GitHub 或镜像）");
};

const prepareNetease = async () => {
  console.log("[1/3] 网易云音乐插件");
  if (existsSync(neteaseEntry)) {
    ok(`已安装：${neteaseEntry}`);
    return;
  }
  const temp = join(root, "music-plugins", "netease.rhineplugin.tmp");
  try {
    mkdirSync(join(root, "music-plugins"), { recursive: true });
    console.log(`  正在下载插件（约 3 MB）...`);
    const size = await download(temp);
    rmSync(neteaseDir, { recursive: true, force: true });
    if (!extract(temp, neteaseDir)) throw new Error("解压失败，可能缺少 unzip / tar 命令");
    ok(`已安装（${(size / 1024 / 1024).toFixed(1)} MB）`);
  } catch (error) {
    warn(`自动安装失败：${error.message}`);
    warn("可以在 Rhine Music Database 的插件市场安装网易云，或手动解压到 music-plugins/netease/");
  } finally {
    rmSync(temp, { force: true });
  }
};

const gitAvailable = () => spawnSync("git", ["--version"], { stdio: "ignore" }).status === 0;

const prepareBridge = () => {
  console.log("[2/3] MusicBridge");
  if (existsSync(join(siblingBridge, "worker.cjs"))) {
    ok(`使用同级仓库：${siblingBridge}`);
    return;
  }
  if (existsSync(join(vendorBridge, "worker.cjs"))) {
    ok(`使用 vendor 目录：${vendorBridge}`);
    return;
  }
  if (!gitAvailable()) {
    warn("没有找到 MusicBridge，也没有 git，可以手动安装 Rhine-Music-Database 到本项目同级目录");
    return;
  }
  console.log("  正在下载 Rhine-Music-Database（首次运行，稍等）...");
  mkdirSync(join(root, "vendor"), { recursive: true });
  const result = spawnSync(
    "git",
    ["clone", "--depth", "1", "https://github.com/Rhine-Music-Database/Rhine-Music-Database.git", join(root, "vendor", "Rhine-Music-Database")],
    { stdio: "inherit" },
  );
  if (result.status === 0 && existsSync(join(vendorBridge, "worker.cjs"))) {
    ok(`已安装：${vendorBridge}`);
  } else {
    warn("MusicBridge 下载失败，在线音乐暂不可用；本地音乐不受影响");
  }
};

const reportPlugins = () => {
  console.log("[3/3] 客户端插件");
  const dirs = clientDataDirs();
  const plugins = dirs.map((dir) => join(dir, "plugins")).find((dir) => existsSync(dir));
  if (!plugins) {
    warn("没有检测到 Rhine Music Database 客户端插件；网易云仍可使用，酷狗 / QQ 需要在客户端插件市场安装");
    return;
  }
  const found = ["kugou", "qq", "netease"].filter((id) => existsSync(join(plugins, id, "plugin.cjs")));
  if (found.length) ok(`已检测到：${found.join("、")}`);
  else warn("客户端插件目录为空；网易云使用项目内的 music-plugins/");
};

try {
  statSync(join(root, "package.json"));
} catch {
  console.log("请在 RhineStudy 项目目录里运行这个脚本。");
  process.exit(1);
}

console.log("");
console.log("RhineStudy 自动配置");
console.log("");
await prepareNetease();
prepareBridge();
reportPlugins();
console.log("");
