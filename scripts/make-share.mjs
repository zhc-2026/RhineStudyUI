#!/usr/bin/env node
/**
 * 生成可以发给朋友的压缩包：
 * 只包含源码、脚本与静态资源，排除个人数据、依赖、构建产物和本地音乐插件。
 * 用法：npm run share
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const root = resolve(import.meta.dirname, "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const version = String(pkg.version ?? "0.0.0");
const date = new Date().toISOString().slice(0, 10).replaceAll("-", "");
const releaseDir = join(root, "release");
const stageRoot = join(releaseDir, ".stage");
const appName = "RhineStudy";
const stageApp = join(stageRoot, appName);
const outFile = join(releaseDir, `${appName}-${version}-${date}.zip`);

const skipTopLevel = new Set([
  "node_modules",
  "data",
  "dist",
  "release",
  "backups",
  "video",
  "music-plugins",
  "vendor",
  ".git",
  ".vscode",
  ".trae",
  ".worktrees",
  ".tools",
  ".main-integration",
  ".vercel",
  ".wrangler",
]);

const skipPath = (rel) => {
  const parts = rel.split(sep);
  if (parts.some((part) => part === ".DS_Store")) return true;
  // 中文名的启动脚本只在本机使用，压缩包里放同内容的 ASCII 名字，避免解压后乱码。
  if (parts[0].startsWith("启动终端.")) return true;
  if (rel.startsWith(join("art", ".cache"))) return true;
  if (rel.startsWith(join("public", "fonts", "novecento"))) return true;
  if (rel.startsWith(join("reference")) && /\.jpe?g$/i.test(rel)) return true;
  if (/\.(mp4|blend1|pyc)$/i.test(rel)) return true;
  if (parts[0] === "__pycache__") return true;
  if (parts[0] === "plans" && /\.(js|json)$/i.test(rel)) return true;
  if (parts[0] === ".env" || parts[0].startsWith(".env.")) return true;
  return false;
};

console.log("");
console.log("RhineStudy 分享包");
console.log("");

rmSync(stageRoot, { recursive: true, force: true });
mkdirSync(stageApp, { recursive: true });

let copied = 0;
for (const entry of readdirSync(root, { withFileTypes: true })) {
  if (skipTopLevel.has(entry.name)) continue;
  if (skipPath(entry.name)) continue;
  cpSync(join(root, entry.name), join(stageApp, entry.name), {
    recursive: true,
    verbatimSymlinks: false,
    filter: (source) => {
      const rel = relative(root, source);
      if (!rel) return true;
      const top = rel.split(sep)[0];
      if (skipTopLevel.has(top)) return false;
      return !skipPath(rel);
    },
  });
  copied += 1;
}

const forbidden = ["data", "node_modules", "music-plugins", "release", ".git"];
const leaked = forbidden.filter((name) => existsSync(join(stageApp, name)));
if (leaked.length) {
  console.error(`包里出现了不该分享的内容：${leaked.join("、")}`);
  process.exit(1);
}

mkdirSync(releaseDir, { recursive: true });
rmSync(outFile, { force: true });

let archived = false;
if (process.platform === "win32") {
  archived = spawnSync("tar", ["-a", "-c", "-f", outFile, appName], { cwd: stageRoot, stdio: "inherit" }).status === 0;
  if (!archived) {
    archived =
      spawnSync(
        "powershell",
        [
          "-NoProfile",
          "-Command",
          `Compress-Archive -Path '${stageApp}' -DestinationPath '${outFile}' -Force`,
        ],
        { stdio: "inherit" },
      ).status === 0;
  }
} else {
  archived = spawnSync("zip", ["-r", "-q", "-X", outFile, appName], { cwd: stageRoot, stdio: "inherit" }).status === 0;
}

rmSync(stageRoot, { recursive: true, force: true });

if (!archived || !existsSync(outFile)) {
  console.error("打包失败：请确认系统里有 zip 或 tar 命令。");
  process.exit(1);
}

const size = (statSync(outFile).size / 1024 / 1024).toFixed(1);
console.log(`  顶层条目：${copied} 项`);
console.log(`  输出文件：${outFile}`);
console.log(`  文件大小：${size} MB`);
console.log("");
console.log("把压缩包发给朋友，解压后：");
console.log("  macOS：双击 start-mac.command");
console.log("  Windows：双击 start-windows.cmd");
console.log("首次运行会自动安装依赖、网易云插件和 MusicBridge。");
console.log("压缩包不包含 data/、本地音乐、登录凭据，可以放心分享。");
console.log("");
