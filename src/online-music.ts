export type OnlineProvider = "kugou" | "qq" | "netease";

export interface OnlineTrack {
  key: string;
  provider: OnlineProvider;
  id: string;
  kind: string;
  title: string;
  artist: string;
  album: string;
  cover: string;
  duration: number;
  raw: Record<string, unknown>;
}

export interface BridgeStatus {
  available: boolean;
  plugins: string[];
  loggedIn: Record<OnlineProvider, boolean>;
}

const REQUEST_TIMEOUT = 30000;

const text = (value: unknown) => (typeof value === "string" ? value : "");

export const toTrack = (raw: unknown, provider: OnlineProvider): OnlineTrack => {
  const item = (raw ?? {}) as Record<string, unknown>;
  const artists = Array.isArray(item.artists) ? item.artists : [];
  const firstArtist = artists[0] as Record<string, unknown> | undefined;
  const album = (item.album ?? {}) as Record<string, unknown>;
  const duration = Number(item.duration ?? item.interval ?? 0);
  const id = text(item.id ?? item.mid ?? item.songmid);
  const kind = text(item.kind) || "song";
  return {
    key: text(item.key) || `${provider}:${kind}:${id}`,
    provider,
    id,
    kind,
    title: text(item.title ?? item.name ?? item.songname) || "未知曲目",
    artist: text(item.artist) || text(firstArtist?.name) || "未知歌手",
    album: text(album.name) || text(item.albumName) || "",
    cover: text(item.cover) || text(album.cover) || "",
    duration: Number.isFinite(duration) ? duration : 0,
    raw: item,
  };
};

const call = async (provider: OnlineProvider, operation: string, args: unknown[]) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
  try {
    const response = await fetch("/api/musicbridge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, operation, args }),
      signal: controller.signal,
    });
    const payload = (await response.json()) as { body?: { code?: number; message?: string; value?: unknown } };
    const body = payload.body ?? {};
    if (!response.ok || body.code !== 200) throw new Error(body.message || "音乐接口请求失败");
    return body.value;
  } catch (error) {
    if ((error as Error).name === "AbortError") throw new Error("音乐接口响应超时");
    throw error;
  } finally {
    clearTimeout(timer);
  }
};

export async function bridgeStatus(): Promise<BridgeStatus> {
  try {
    const response = await fetch("/api/musicbridge/status", { cache: "no-store" });
    if (!response.ok) throw new Error("unavailable");
    const data = (await response.json()) as BridgeStatus;
    return { available: Boolean(data.available), plugins: data.plugins ?? [], loggedIn: data.loggedIn ?? { kugou: false, qq: false, netease: false } };
  } catch {
    return { available: false, plugins: [], loggedIn: { kugou: false, qq: false, netease: false } };
  }
}

export async function searchOnline(provider: OnlineProvider, query: string, kind = "song", offset = 0) {
  const value = (await call(provider, "search", [query, kind, offset])) as {
    items?: unknown[];
    more?: boolean;
    total?: number;
    notice?: string;
  };
  return {
    tracks: (value.items ?? []).map((item) => toTrack(item, provider)),
    more: Boolean(value.more),
    total: Number(value.total ?? 0),
    notice: text(value.notice),
  };
}

export async function discoverOnline(provider: OnlineProvider, tab: string, offset = 0) {
  const value = (await call(provider, "discover", [tab, offset, ""])) as {
    items?: unknown[];
    more?: boolean;
    total?: number;
  };
  return {
    tracks: (value.items ?? []).map((item) => toTrack(item, provider)),
    more: Boolean(value.more),
    total: Number(value.total ?? 0),
  };
}

export async function resolvePlayback(provider: OnlineProvider, track: OnlineTrack, quality = "exhigh") {
  const value = (await call(provider, "playback", [track.raw, quality, false])) as { url?: string; trial?: boolean };
  if (!value.url) throw new Error("这首歌曲暂时没有可用音源，可能需要登录或会员");
  return { url: value.url, trial: Boolean(value.trial) };
}

/** 没有登录时读取试听片段。 */
export async function previewOnline(provider: OnlineProvider, track: OnlineTrack) {
  const value = (await call(provider, "preview", [track.raw, "standard", false])) as { url?: string };
  if (!value.url) throw new Error("这首歌曲没有可用的试听音源");
  return { url: value.url };
}

/** 读取歌单、专辑或歌手的曲目列表。 */export async function detailOnline(provider: OnlineProvider, track: OnlineTrack) {
  const value = (await call(provider, "detail", [track.raw])) as unknown;
  const list = Array.isArray(value) ? value : [];
  const entity = list[0] ? toTrack(list[0], provider) : track;
  const tracks = Array.isArray(list[1])
    ? (list[1] as unknown[]).map((item) => toTrack(item, provider)).filter((item) => !item.kind || item.kind === "song")
    : [];
  return { entity, tracks };
}

export async function userPlaylists(provider: OnlineProvider) {
  const value = (await call(provider, "userPlaylists", [])) as { items?: unknown[] };
  return (value.items ?? []).map((item) => toTrack(item, provider));
}

export async function likedSongs(provider: OnlineProvider, offset = 0) {
  const value = (await call(provider, "likedSongs", [offset])) as { items?: unknown[] };
  return (value.items ?? []).map((item) => toTrack(item, provider));
}

export async function loginBegin(provider: OnlineProvider, method: string) {
  const value = (await call(provider, "loginBegin", [method])) as { token?: string; qrImage?: string; qrText?: string };
  return { token: text(value.token), qrImage: text(value.qrImage), qrText: text(value.qrText) };
}

export async function loginPoll(provider: OnlineProvider, token: string) {
  const value = (await call(provider, "loginPoll", [token])) as { status?: string; code?: number; message?: string };
  return { status: text(value.status), code: Number(value.code ?? 0), message: text(value.message) };
}

export async function accountInfo(provider: OnlineProvider) {
  const value = (await call(provider, "account", [])) as {
    profile?: { nickname?: string; name?: string; avatar?: string };
    nickname?: string;
    vip?: boolean;
  };
  return {
    nickname: text(value.profile?.nickname ?? value.profile?.name ?? value.nickname),
    avatar: text(value.profile?.avatar),
    vip: Boolean(value.vip),
  };
}

export async function logoutProvider(provider: OnlineProvider) {
  await fetch(`/api/musicbridge/cookies?provider=${provider}`, { method: "DELETE" }).catch(() => {});
}

export const streamUrl = (url: string) => `/api/musicbridge/stream?url=${encodeURIComponent(url)}`;
export const coverUrl = (url: string) => (url ? `/api/musicbridge/cover?url=${encodeURIComponent(url)}` : "");
