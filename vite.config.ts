import { defineConfig, type Plugin } from "vite";
import { existsSync, readFileSync, createReadStream } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { extname, dirname, join, resolve } from "node:path";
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
