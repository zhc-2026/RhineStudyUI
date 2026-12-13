import { defineConfig, type Plugin } from "vite";
import { existsSync, readFileSync, createReadStream } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { extname, dirname, join, resolve } from "node:path";
import { homedir } from "node:os";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import type { IncomingMessage, ServerResponse } from "node:http";

// Keep Blender's stable source/export paths, while production URLs identify
// exact bytes and can be cached without revalidation across deployments.
const models = ["archive-cassette", "archive-assembly"].map(name => {
  const source = readFileSync(`public/assets/${name}.glb`);
  const hash = createHash("sha256").update(source).digest("hex").slice(0,16);
  return { key:`assets/${name}.glb`, fileName:`assets/${name}.${hash}.glb`, source };
});
const hasNovecento = ["Normal", "DemiBold", "Bold"].every(weight =>
  existsSync(`public/fonts/novecento/webFonts/NovecentoSansWide${weight}/font.woff2`),
);

const dataDir = resolve("data");
const storeFile = join(dataDir, "store.json");
const musicDir = join(dataDir, "music");
const musicIndex = join(musicDir, "index.json");

const readJson = async <T>(path: string, fallback: T): Promise<T> => {
  try { return JSON.parse(await readFile(path, "utf8")) as T; } catch { return fallback; }
};
const writeJson = async (path: string, value: unknown) => {
  await mkdir(dirname(path), { recursive: true });
  const temp = `${path}.tmp`;
  await writeFile(temp, JSON.stringify(value, null, 2));
  await rename(temp, path);
};
const readRaw = (request: IncomingMessage, limit: number) =>
  new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) { reject(new Error("文件太大")); request.destroy(); return; }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
const sendJson = (response: ServerResponse, value: unknown, status = 200) => {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.end(JSON.stringify(value));
};

// 同一个文件的读改写必须串行，否则多个并发请求只会有最后一个键留下。
let storeLock: Promise<void> = Promise.resolve();
const applyStore = (entries: Record<string, string | null>) => {
  storeLock = storeLock
    .catch(() => {})
    .then(async () => {
      const store = await readJson<Record<string, string>>(storeFile, {});
      for (const [key, value] of Object.entries(entries)) {
        if (!key.startsWith("rhine-")) continue;
        if (value === null) delete store[key];
        else if (typeof value === "string") store[key] = value;
      }
      await writeJson(storeFile, store);
    });
  return storeLock;
};

interface MusicTrack { id: string; name: string; type: string; size: number; ext: string; addedAt: number }

/* ---------- 在线音乐：复用 Rhine-Music-Database 的 MusicBridge 插件 ---------- */

// MusicBridge 可以放在同级仓库，也可以由 setup 脚本装进 vendor/。
const bridgeCandidates = [
  process.env.RHINE_MUSICBRIDGE_ROOT,
  resolve("../Rhine-Music-Database/MusicBridge"),
  resolve("vendor/Rhine-Music-Database/MusicBridge"),
].filter((value): value is string => Boolean(value));
const bridgeRoot = bridgeCandidates.find((item) => existsSync(join(item, "worker.cjs"))) ?? bridgeCandidates[0];
const bridgeWorker = join(bridgeRoot, "worker.cjs");

// 客户端数据目录按平台解析，Windows 在 %APPDATA%，Linux 在 XDG_DATA_HOME。
const clientDataCandidates = (() => {
  const names = ["RhineMusicDatabase", "rhine.music.database"];
  if (process.platform === "win32") {
    const roaming = process.env.APPDATA ?? join(homedir(), "AppData", "Roaming");
    return [
      join(roaming, names[0], names[1]),
      join(roaming, names[1]),
      join(process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"), names[0], names[1]),
    ];
  }
  if (process.platform === "darwin") {
    return [join(homedir(), "Library", "Application Support", names[0], names[1])];
  }
  const dataHome = process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share");
  return [join(dataHome, names[0], names[1]), join(homedir(), ".config", names[0], names[1])];
})();
const appSupport = clientDataCandidates.find((item) => existsSync(item)) ?? clientDataCandidates[0];
const pluginRoot = process.env.RHINE_PLUGIN_ROOT ?? join(appSupport, "plugins");
const pluginData = process.env.RHINE_PLUGIN_DATA ?? join(appSupport, "plugin-data");
// 网易云插件不在客户端里时，从项目自己的 music-plugins/ 目录加载。
const neteaseRoot = process.env.RHINE_NETEASE_PLUGINS ?? resolve("music-plugins");
const cookieFile = join(dataDir, "musicbridge", "cookies.json");
// 设备指纹放在项目里，避免和客户端的设备状态互相影响；酷狗要靠它换取 dfid。
const kugouDevice = join(dataDir, "musicbridge", "kugou", "kugou-device.json");

const PROVIDERS = ["kugou", "qq", "netease"];
const hasPlugin = (root: string, provider: string) => existsSync(join(root, provider, "plugin.cjs"));
const providerRoot = (provider: string) =>
  provider === "netease" && !hasPlugin(pluginRoot, provider) && hasPlugin(neteaseRoot, provider) ? neteaseRoot : pluginRoot;
const providerAvailable = (provider: string) => hasPlugin(providerRoot(provider), provider);
const bridgeAvailable = () => existsSync(bridgeWorker) && PROVIDERS.some(providerAvailable);

interface PendingCall {
  resolve: (value: { body: unknown; cookies: string[]; secrets: Record<string, unknown> }) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface BridgeState {
  child: ChildProcessWithoutNullStreams | null;
  buffer: string;
  error: string;
}

const bridge = {
  nextId: 1,
  pending: new Map<number, PendingCall>(),
  workers: new Map<string, BridgeState>(),
};

const bridgeState = (root: string) => {
  let state = bridge.workers.get(root);
  if (!state) {
    state = { child: null, buffer: "", error: "" };
    bridge.workers.set(root, state);
  }
  return state;
};

const startBridge = (root: string) => {
  const state = bridgeState(root);
  if (state.child) return state.child;
  if (!existsSync(bridgeWorker) || !existsSync(root)) throw new Error("没有找到 MusicBridge 或插件目录");
  const child = spawn(process.execPath, [bridgeWorker], {
    cwd: bridgeRoot,
    env: {
      ...process.env,
      RHINE_CLIENT_VERSION: "2.0.0",
      RHINE_PLATFORM: process.platform === "win32" ? "windows" : process.platform === "darwin" ? "macos" : "linux",
      RHINE_USER_PLUGINS: root,
      // QQ 插件会起一个本地服务，默认 3200；换一个随机端口，避免和客户端或旧进程冲突。
      PORT: String(3200 + Math.floor(Math.random() * 180)),
    },
    stdio: ["pipe", "pipe", "pipe"],
  });
  state.child = child;
  state.buffer = "";
  state.error = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    state.buffer += chunk;
    let index = state.buffer.indexOf("\n");
    while (index >= 0) {
      const line = state.buffer.slice(0, index).trim();
      state.buffer = state.buffer.slice(index + 1);
      if (line) {
        try {
          const message = JSON.parse(line) as { id?: number; body?: unknown; cookies?: string[] } & Record<string, unknown>;
          const call = message.id ? bridge.pending.get(message.id) : undefined;
          if (call) {
            clearTimeout(call.timer);
            bridge.pending.delete(message.id!);
            const secrets: Record<string, unknown> = {};
            for (const key of ["kugouCredentials", "qqSessions"]) {
              if (message[key] !== undefined) secrets[key] = message[key];
            }
            call.resolve({ body: message.body, cookies: message.cookies ?? [], secrets });
          }
        } catch {
          // 忽略无法解析的输出行。
        }
      }
      index = state.buffer.indexOf("\n");
    }
  });
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk: string) => {
    state.error = chunk.slice(0, 400);
  });
  const fail = () => {
    if (state.child === child) state.child = null;
    const raw = state.error;
    const message = raw.includes("EADDRINUSE")
      ? "在线音乐需要的本地端口被占用，重启开发服务器后再试"
      : raw
        ? `音乐插件退出：${raw.split("\n").find((line) => line.trim()) ?? ""}`
        : "音乐插件进程已退出，请重启开发服务器";
    for (const [, call] of bridge.pending) {
      clearTimeout(call.timer);
      call.reject(new Error(message));
    }
    bridge.pending.clear();
  };
  child.on("exit", fail);
  child.on("error", fail);
  return child;
};

const bridgeCall = (provider: string, operation: string, args: unknown[], cookies: Record<string, unknown>) =>
  new Promise<{ body: unknown; cookies: string[]; secrets: Record<string, unknown> }>((resolve, reject) => {
    const child = startBridge(providerRoot(provider));
    const id = bridge.nextId++;
    const env =
      provider === "kugou"
        ? {
            RHINE_KUGOU_EDITION: "standard",
            RHINE_KUGOU_DEVICE_STATE_PATH: kugouDevice,
          }
        : provider === "qq"
          ? { RHINE_QQ_DEVICE_STATE_PATH: join(pluginData, "qq", "qq-device.json") }
          : {};
    const timer = setTimeout(() => {
      bridge.pending.delete(id);
      reject(new Error("音乐接口响应超时"));
    }, 30000);
    bridge.pending.set(id, { resolve, reject, timer });
    child.stdin.write(
      `${JSON.stringify({ id, route: `/native/${provider}/${operation}`, params: { args }, cookies, env })}\n`,
    );
  });

const parseCookieLines = (target: Record<string, unknown>, lines: string[]) => {
  for (const line of lines) {
    const match = /^\s*([^=;]+)=([^;]*)/.exec(line);
    if (match) target[match[1].trim()] = match[2];
  }
};

const readCookieStore = () => readJson<Record<string, Record<string, unknown>>>(cookieFile, {});

const saveProvider = async (provider: string, cookies: Record<string, unknown>, reply: { cookies: string[]; secrets: Record<string, unknown> }) => {
  const next = { ...cookies };
  parseCookieLines(next, reply.cookies);
  // 插件把登录态放在 secretState 里，回传时要放回它读取的键名。
  for (const [key, value] of Object.entries(reply.secrets)) {
    if (key === "kugouCredentials") next.__kugou = value;
    else if (key === "qqSessions") next.__qqSessions = value;
    else next[key] = value;
  }
  const jar = await readCookieStore();
  jar[provider] = next;
  await writeJson(cookieFile, jar);
  return next;
};

const stopBridge = (root: string) =>
  new Promise<void>((resolve) => {
    const state = bridgeState(root);
    const child = state.child;
    if (!child) {
      resolve();
      return;
    }
    child.once("exit", () => resolve());
    setTimeout(resolve, 2000);
    child.kill();
  });

const providerLoggedIn = (jar: Record<string, unknown> | undefined, provider: string) => {
  const cookies = jar ?? {};
  if (provider === "kugou") {
    const credentials = (cookies.__kugou ?? {}) as Record<string, unknown>;
    return Boolean(credentials.token || credentials.userid || cookies.token || cookies.userid);
  }
  if (provider === "netease") {
    return Boolean(cookies.MUSIC_U);
  }
  const sessions = Array.isArray(cookies.__qqSessions) ? cookies.__qqSessions : [];
  return Boolean(sessions.length || cookies.qqmusic_session || cookies.uin || cookies.qqmusic_key);
};

const ALLOWED_HOSTS = ["kugou.com", "kgimg.com", "qq.com", "qpic.cn", "qqmusic.qq.com", "126.net", "127.net", "163.com"];
const LOOPBACK_HOSTS = ["127.0.0.1", "localhost", "::1"];
const safeRemoteUrl = (value: string | null) => {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (!/^https?:$/.test(url.protocol)) return null;
    const host = url.hostname.toLowerCase();
    if (LOOPBACK_HOSTS.includes(host)) return url;
    if (!ALLOWED_HOSTS.some((item) => host === item || host.endsWith(`.${item}`))) return null;
    return url;
  } catch {
    return null;
  }
};

const streamRemote = async (request: IncomingMessage, response: ServerResponse, url: URL) => {
  const headers: Record<string, string> = {
    "User-Agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
  };
  if (url.hostname.includes("kugou") || url.hostname.includes("kgimg")) headers.Referer = "https://www.kugou.com/";
  if (url.hostname.includes("qq.com") || url.hostname.includes("qpic")) headers.Referer = "https://y.qq.com/";
  if (request.headers.range) headers.Range = request.headers.range;
  const upstream = await fetch(url, { headers });
  if (!upstream.ok && upstream.status !== 206) {
    response.statusCode = upstream.status;
    response.end();
    return;
  }
  response.statusCode = upstream.status;
  for (const key of ["content-type", "content-length", "content-range", "accept-ranges", "cache-control"]) {
    const value = upstream.headers.get(key);
    if (value) response.setHeader(key, value);
  }
  if (!response.getHeader("accept-ranges")) response.setHeader("Accept-Ranges", "bytes");
  response.setHeader("Cache-Control", "public, max-age=3600");
  if (!upstream.body) {
    response.end();
    return;
  }
  const reader = upstream.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) response.write(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
    response.end();
  }
};


/** 把计划、日志、计时、插件与音乐真正写成项目 data/ 目录里的文件。 */
const persistence = (): Plugin => ({
  name: "rhine-persistence",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use((request, response, next) => {
      const url = new URL(request.url ?? "/", "http://localhost");
      if (!url.pathname.startsWith("/api/")) { next(); return; }
      void (async () => {
        try {
          if (url.pathname === "/api/store" && request.method === "GET") {
            sendJson(response, await readJson<Record<string, string>>(storeFile, {}));
            return;
          }
          if (url.pathname === "/api/store" && request.method === "POST") {
            const body = JSON.parse((await readRaw(request, 8 * 1024 * 1024)).toString("utf8")) as {
              key?: string;
              value?: string | null;
              entries?: Record<string, string | null>;
            };
            const entries = body.entries ?? (typeof body.key === "string" ? { [body.key]: body.value ?? null } : {});
            if (!Object.keys(entries).length) throw new Error("没有要保存的数据");
            await applyStore(entries);
            sendJson(response, { ok: true, saved: Object.keys(entries).length });
            return;
          }
          if (url.pathname === "/api/musicbridge/status" && request.method === "GET") {
            const jar = await readCookieStore();
            sendJson(response, {
              available: bridgeAvailable(),
              worker: bridgeWorker,
              plugins: PROVIDERS.filter(providerAvailable),
              loggedIn: {
                kugou: providerLoggedIn(jar.kugou, "kugou"),
                qq: providerLoggedIn(jar.qq, "qq"),
                netease: providerLoggedIn(jar.netease, "netease"),
              },
            });
            return;
          }
          if (url.pathname === "/api/musicbridge" && request.method === "POST") {
            const payload = JSON.parse((await readRaw(request, 1024 * 1024)).toString("utf8")) as {
              provider?: string;
              operation?: string;
              args?: unknown[];
            };
            const provider = String(payload.provider ?? "");
            const operation = String(payload.operation ?? "");
            if (!PROVIDERS.includes(provider)) throw new Error("不支持的在线音乐来源");
            if (!/^[a-zA-Z]+$/.test(operation)) throw new Error("不支持的操作");
            const jar = await readCookieStore();
            let cookies = jar[provider] ?? {};
            let result = await bridgeCall(provider, operation, Array.isArray(payload.args) ? payload.args : [], cookies);
            cookies = await saveProvider(provider, cookies, result);
            // 酷狗的设备状态偶尔会失效，注册不到 dfid 时换一套设备指纹重试一次。
            const message = String((result.body as { message?: string } | null)?.message ?? "");
            if (provider === "kugou" && message.includes("dfid")) {
              await unlink(kugouDevice).catch(() => {});
              await stopBridge(providerRoot("kugou"));
              result = await bridgeCall(provider, operation, Array.isArray(payload.args) ? payload.args : [], cookies);
              await saveProvider(provider, cookies, result);
            }
            const body = result.body as { code?: number } | null;
            sendJson(response, { ok: body?.code === 200, body });
            return;
          }
          if (url.pathname === "/api/musicbridge/cookies" && request.method === "DELETE") {
            const provider = url.searchParams.get("provider") ?? "";
            const jar = await readCookieStore();
            delete jar[provider];
            await writeJson(cookieFile, jar);
            sendJson(response, { ok: true });
            return;
          }
          if (url.pathname === "/api/musicbridge/stream" && request.method === "GET") {
            const target = safeRemoteUrl(url.searchParams.get("url"));
            if (!target) { sendJson(response, { error: "音频地址不受支持" }, 403); return; }
            await streamRemote(request, response, target);
            return;
          }
          if (url.pathname === "/api/musicbridge/cover" && request.method === "GET") {
            const target = safeRemoteUrl(url.searchParams.get("url"));
            if (!target) { sendJson(response, { error: "图片地址不受支持" }, 403); return; }
            await streamRemote(request, response, target);
            return;
          }
          if (url.pathname === "/api/music" && request.method === "GET") {
            const index = await readJson<MusicTrack[]>(musicIndex, []);
            sendJson(response, index.map(({ ext, addedAt, ...track }) => ({ ...track, addedAt })));
            return;
          }
          if (url.pathname === "/api/music" && request.method === "POST") {
            const rawName = url.searchParams.get("name") ?? "track";
            const name = rawName.replace(/[\\/:*?"<>|]/g, "_").slice(0, 120);
            const type = url.searchParams.get("type") ?? "audio/mpeg";
            const body = await readRaw(request, 120 * 1024 * 1024);
            if (!body.length) throw new Error("文件为空");
            await mkdir(musicDir, { recursive: true });
            const id = randomUUID();
            const ext = extname(name) || ".mp3";
            await writeFile(join(musicDir, `${id}${ext}`), body);
            const index = await readJson<MusicTrack[]>(musicIndex, []);
            const track: MusicTrack = { id, name: name.replace(/\.[^.]+$/, ""), type, size: body.length, ext, addedAt: Date.now() };
            index.push(track);
            await writeJson(musicIndex, index);
            sendJson(response, { id: track.id, name: track.name, type: track.type, size: track.size, addedAt: track.addedAt });
            return;
          }
          if (url.pathname.startsWith("/api/music/")) {
            const id = decodeURIComponent(url.pathname.slice("/api/music/".length));
            const index = await readJson<MusicTrack[]>(musicIndex, []);
            const track = index.find((item) => item.id === id);
            if (!track) { sendJson(response, { error: "没有这首音乐" }, 404); return; }
            const file = join(musicDir, `${track.id}${track.ext}`);
            if (request.method === "DELETE") {
              await unlink(file).catch(() => {});
              await writeJson(musicIndex, index.filter((item) => item.id !== id));
              sendJson(response, { ok: true });
              return;
            }
            const info = await stat(file);
            const range = request.headers.range;
            response.setHeader("Accept-Ranges", "bytes");
            response.setHeader("Content-Type", track.type || "audio/mpeg");
            if (range) {
              const match = /bytes=(\d*)-(\d*)/.exec(range);
              const start = match?.[1] ? Number(match[1]) : 0;
              const end = match?.[2] ? Number(match[2]) : info.size - 1;
              if (start >= info.size || end < start) { response.statusCode = 416; response.end(); return; }
              response.statusCode = 206;
              response.setHeader("Content-Range", `bytes ${start}-${end}/${info.size}`);
              response.setHeader("Content-Length", String(end - start + 1));
              createReadStream(file, { start, end }).pipe(response);
              return;
            }
            response.statusCode = 200;
            response.setHeader("Content-Length", String(info.size));
            createReadStream(file).pipe(response);
            return;
          }
          sendJson(response, { error: "未知接口" }, 404);
        } catch (error) {
          sendJson(response, { error: (error as Error).message }, 400);
        }
      })();
    });
  },
});

export default defineConfig(({ mode }) => ({
  base: mode === "wallpaper" ? "./" : "/",
  define: {
    __RHINE_MODELS__: JSON.stringify(Object.fromEntries(models.map(model => [model.key,model.fileName]))),
    __RHINE_NOVECENTO__: JSON.stringify(hasNovecento),
  },
  plugins: [persistence(), {
    name: "versioned-model-assets", apply: "build",
    buildStart() { for (const model of models) this.emitFile({type:"asset",fileName:model.fileName,source:model.source}); },
  }, ...(mode === "wallpaper" ? [{
    name: "wallpaper-host",
    transformIndexHtml(html: string) {
      return { html: html.replace(/\s*<link rel="manifest"[^>]*>/, ""), tags: [{
        tag: "script", children: readFileSync("wallpaper/host.js", "utf8"), injectTo: "head-prepend" as const,
      }] };
    },
  }] : [])],
}));
