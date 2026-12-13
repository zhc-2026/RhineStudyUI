import { persistenceAvailable, persistenceEndpoints } from "./persist";
import { coverUrl, previewOnline, resolvePlayback, streamUrl, type OnlineProvider, type OnlineTrack } from "./online-music";
import { escapeHtml } from "./html";

const DB_NAME = "rhine-music";
const STORE = "tracks";
const STATE_KEY = "rhine-music-state";
const FAVORITE_KEY = "rhine-music-favorites";
const MODE_KEY = "rhine-music-mode";

type MusicSource = "local" | OnlineProvider;
type PlayMode = "sequential" | "repeat-one" | "shuffle";

const PLAY_MODES: { id: PlayMode; label: string }[] = [
  { id: "sequential", label: "顺序播放" },
  { id: "repeat-one", label: "单曲循环" },
  { id: "shuffle", label: "随机播放" },
];

// 播放控制统一用细线图标，保持和原界面一致，不再用文字按钮。
const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICONS: Record<string, string> = {
  prev: svg('<path d="M6 5v14"/><path d="M18.5 5.6 9 12l9.5 6.4z" fill="currentColor" stroke="none"/>'),
  next: svg('<path d="M18 5v14"/><path d="M5.5 5.6 15 12l-9.5 6.4z" fill="currentColor" stroke="none"/>'),
  play: svg('<path d="M8 5.5 19 12 8 18.5z" fill="currentColor" stroke="none"/>'),
  pause: svg('<path d="M8.5 5v14M15.5 5v14" stroke-width="2.2"/>'),
  back10: svg('<path d="M4.5 10a8 8 0 1 1 1.8 6.4"/><path d="M4 5v5h5"/><text x="12" y="15.5" text-anchor="middle" font-size="7.5" fill="currentColor" stroke="none" font-family="sans-serif">10</text>'),
  fwd10: svg('<path d="M19.5 10a8 8 0 1 0-1.8 6.4"/><path d="M20 5v5h-5"/><text x="12" y="15.5" text-anchor="middle" font-size="7.5" fill="currentColor" stroke="none" font-family="sans-serif">10</text>'),
  heart: svg('<path d="M12 19.5 5.5 13a4.2 4.2 0 0 1 6-6L12 7.6 12.5 7a4.2 4.2 0 0 1 6 6z"/>'),
  heartFilled: svg('<path d="M12 19.5 5.5 13a4.2 4.2 0 0 1 6-6L12 7.6 12.5 7a4.2 4.2 0 0 1 6 6z" fill="currentColor"/>'),
  list: svg('<path d="M4 7h16M4 12h16M4 17h10"/>'),
  open: svg('<path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>'),
  sequential: svg('<path d="M4 7h12l-2.5-2.5M20 17H8l2.5 2.5"/>'),
  repeatOne: svg('<path d="M4 7h12l-2.5-2.5M20 17H8l2.5 2.5"/><text x="12" y="14.5" text-anchor="middle" font-size="7" fill="currentColor" stroke="none" font-family="sans-serif">1</text>'),
  shuffle: svg('<path d="M4 6h3l10 12h3"/><path d="M17 6h3v3"/><path d="M4 18h3l3-3.6"/><path d="M20 15v3h-3"/>'),
};

export interface MusicTrack {
  key: string;
  source: MusicSource;
  kind?: string;
  title: string;
  artist: string;
  album?: string;
  cover?: string;
  id?: string | number;
  url?: string;
  blob?: Blob;
  size?: number;
  type?: string;
  duration?: number;
  raw?: OnlineTrack;
}

interface LocalRecord {
  id?: number | string;
  name: string;
  type: string;
  size: number;
  addedAt: number;
  blob?: Blob;
  url?: string;
}

const openDb = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const requestResult = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const clock = (seconds: number) => {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const total = Math.floor(seconds);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

const readFavorites = (): MusicTrack[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(FAVORITE_KEY) ?? "[]") as MusicTrack[];
    return Array.isArray(raw) ? raw.filter((item) => item && item.key) : [];
  } catch {
    return [];
  }
};

export class MusicPlayer {
  private root: HTMLElement;
  private audio = new Audio();
  private local: MusicTrack[] = [];
  private favorites: MusicTrack[] = readFavorites();
  private sessions = new Map<string, MusicTrack[]>();
  private queueName = "本地音乐";
  private queue: MusicTrack[] = [];
  private index = -1;
  private objectUrl?: string;
  private dragging = false;
  private openState = false;
  private listOpen = false;
  private volume = 0.7;
  private loading = false;
  private mode: PlayMode = "sequential";

  constructor(
    private stage: HTMLElement,
    private hooks: {
      notify: (message: string) => void;
      play: (sound: "ui-tick" | "confirm") => void;
      onPlayingChange: (playing: boolean) => void;
      onRequestPage?: (tab?: string) => void;
      onError?: (message: string) => void;
    },
  ) {
    stage.insertAdjacentHTML(
      "beforeend",
      `<aside class="music-player" role="region" aria-label="音乐播放器" data-open="false" hidden>
        <div class="music-grip" data-music="grip">
          <div class="music-kicker"><span>MUSIC</span><b data-music-state>待播放</b></div>
          <button data-music="close" aria-label="关闭播放器">×</button>
        </div>
        <div class="music-now">
          <div class="music-cover" data-music-cover><span>M</span></div>
          <div class="music-now-text">
            <div class="music-title" data-music-title>未选择曲目</div>
            <div class="music-meta" data-music-meta>选择来源后开始播放</div>
          </div>
        </div>
        <div class="music-rule" data-music-seek role="slider" aria-label="播放进度"><i></i></div>
        <div class="music-time"><span data-music-now>00:00</span><span data-music-total>00:00</span></div>
        <div class="music-controls">
          <button data-music="prev" title="上一首" aria-label="上一首">${ICONS.prev}</button>
          <button data-music="back10" title="后退 10 秒" aria-label="后退 10 秒">${ICONS.back10}</button>
          <button class="primary" data-music="toggle" title="播放" aria-label="播放">${ICONS.play}</button>
          <button data-music="fwd10" title="快进 10 秒" aria-label="快进 10 秒">${ICONS.fwd10}</button>
          <button data-music="next" title="下一首" aria-label="下一首">${ICONS.next}</button>
          <button data-music="mode" title="顺序播放" aria-label="顺序播放">${ICONS.sequential}</button>
          <button data-music="favorite" title="收藏" aria-label="收藏">${ICONS.heart}</button>
          <button data-music="list" title="歌单" aria-label="打开歌单">${ICONS.list}</button>
          <button data-music="page" title="打开音乐页" aria-label="打开音乐页">${ICONS.open}</button>
        </div>
        <div class="music-volume"><span>音量</span><input type="range" min="0" max="100" value="70" data-music-volume aria-label="音量" /><output data-music-volume-text>70%</output></div>
        <div class="music-list" data-music-list hidden></div>
        <input type="file" accept="audio/*" multiple data-music-file hidden />
      </aside>`,
    );
    this.root = stage.querySelector(".music-player")!;
    this.root.addEventListener("click", (event) => this.onClick(event));
    this.root.addEventListener("input", (event) => this.onInput(event));
    this.root.querySelector<HTMLInputElement>("[data-music-file]")!.addEventListener("change", (event) => {
      void this.addFiles((event.target as HTMLInputElement).files);
    });
    this.root.querySelector<HTMLElement>("[data-music-seek]")!.addEventListener("pointerdown", (event) => this.seekTo(event));
    this.bindDrag();
    this.audio.addEventListener("timeupdate", () => this.renderTime());
    this.audio.addEventListener("loadedmetadata", () => this.renderTime());
    this.audio.addEventListener("ended", () => this.handleEnded());
    this.audio.addEventListener("error", () => {
      if (this.index >= 0 && !this.loading) {
        this.hooks.notify("这个音频无法播放，试试其他曲目");
        this.setPlayingState(false);
      }
    });
    try {
      const state = JSON.parse(localStorage.getItem(STATE_KEY) ?? "{}") as { volume?: number };
      if (typeof state.volume === "number") this.volume = Math.min(1, Math.max(0, state.volume));
    } catch {
      // 使用默认音量。
    }
    const storedMode = localStorage.getItem(MODE_KEY);
    if (storedMode === "sequential" || storedMode === "repeat-one" || storedMode === "shuffle") this.mode = storedMode;
    this.audio.volume = this.volume;
    this.renderVolume();
    this.renderMode();
    this.queue = this.local;
    void this.load();
  }

  /* ---------- 数据 ---------- */

  private async load() {
    if (persistenceAvailable()) {
      try {
        const response = await fetch(persistenceEndpoints.music, { cache: "no-store" });
        if (response.ok) {
          const list = (await response.json()) as { id: string; name: string; type: string; size: number; addedAt: number }[];
          this.local = list.map((item) => ({
            key: `local:${item.id}`,
            source: "local",
            title: item.name,
            artist: "本地文件",
            id: item.id,
            url: `${persistenceEndpoints.music}/${encodeURIComponent(item.id)}`,
            size: item.size,
            type: item.type,
          }));
          this.afterLocalChange();
          return;
        }
      } catch {
        // 退回 IndexedDB。
      }
    }
    try {
      const db = await openDb();
      const tx = db.transaction(STORE, "readonly");
      const all = await requestResult(tx.objectStore(STORE).getAll() as IDBRequest<LocalRecord[]>);
      this.local = all.map((item) => ({
        key: `local:${item.id}`,
        source: "local",
        title: item.name,
        artist: "本地文件",
        id: item.id,
        blob: item.blob,
        size: item.size,
        type: item.type,
      }));
      db.close();
      this.afterLocalChange();
    } catch {
      this.hooks.notify("浏览器不支持本地音乐存储");
    }
  }

  private afterLocalChange() {
    if (this.queueName === "本地音乐") this.queue = this.local;
    this.renderCount();
    this.renderList();
    if (this.index < 0 && this.queue.length) this.select(0, false);
  }

  /** 把搜索结果或推荐列表作为一个临时歌单播放。 */
  playTracks(name: string, tracks: MusicTrack[], start = 0) {
    if (!tracks.length) return;
    this.sessions.set(name, tracks);
    this.queueName = name;
    this.queue = tracks;
    this.select(start, true);
    this.renderList();
  }

  /** 切换歌单但不自动播放。 */
  openQueue(name: string) {
    const queue = this.queueFor(name);
    if (!queue) return;
    this.queueName = name;
    this.queue = queue;
    this.index = -1;
    this.audio.pause();
    this.setPlayingState(false);
    this.renderTrack();
    this.renderList();
  }

  private queueFor(name: string) {
    if (name === "本地音乐") return this.local;
    if (name === "收藏") return this.favorites;
    return this.sessions.get(name);
  }

  queueList() {
    return Array.from(this.sessions.keys())
      .map((name) => ({ name, count: this.sessions.get(name)?.length ?? 0 }))
      .concat([
        { name: "本地音乐", count: this.local.length },
        { name: "收藏", count: this.favorites.length },
      ])
      .filter((item) => item.count > 0);
  }

  get currentTrack(): MusicTrack | null {
    return this.queue[this.index] ?? null;
  }

  get currentQueueName() {
    return this.queueName;
  }

  isFavorite(key: string) {
    return this.favorites.some((item) => item.key === key);
  }

  /* ---------- 播放 ---------- */

  private async select(index: number, autoplay = false) {
    if (index < 0 || index >= this.queue.length) return;
    this.index = index;
    const track = this.queue[index];
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = undefined;
    }
    this.loading = true;
    this.renderTrack();
    this.root.querySelector("[data-music-state]")!.textContent = "读取中";
    try {
      if (track.source === "local") {
        if (track.url) this.audio.src = track.url;
        else if (track.blob) {
          this.objectUrl = URL.createObjectURL(track.blob);
          this.audio.src = this.objectUrl;
        }
        this.audio.load();
      } else {
        try {
          const resolved = await resolvePlayback(track.source, track.raw as OnlineTrack);
          this.audio.src = streamUrl(resolved.url);
        } catch (error) {
          if (track.source !== "qq") throw error;
          const preview = await previewOnline(track.source, track.raw as OnlineTrack);
          this.audio.src = streamUrl(preview.url);
          this.hooks.notify("未登录，先播放试听片段");
        }
        this.audio.load();
      }
      this.renderTrack();
      if (autoplay) await this.play();
      else this.setPlayingState(false);
    } catch (error) {
      const message = (error as Error).message;
      this.hooks.notify(message);
      this.hooks.onError?.(message);
      this.setPlayingState(false);
    } finally {
      this.loading = false;
    }
  }

  private async play() {
    if (this.index < 0) {
      if (!this.queue.length) {
        this.hooks.notify(this.queueName === "本地音乐" ? "先导入本地音频，或切换到在线音乐" : "这个歌单是空的");
        return;
      }
      await this.select(0, true);
      return;
    }
    try {
      await this.audio.play();
      this.setPlayingState(true);
    } catch {
      this.hooks.notify("浏览器阻止了播放，请再点一次播放");
      this.setPlayingState(false);
    }
  }

  private pause() {
    this.audio.pause();
    this.setPlayingState(false);
  }

  private next() {
    if (!this.queue.length) return;
    void this.select(this.mode === "shuffle" ? this.randomIndex() : (this.index + 1) % this.queue.length, true);
  }

  private prev() {
    if (!this.queue.length) return;
    void this.select(this.mode === "shuffle" ? this.randomIndex() : (this.index - 1 + this.queue.length) % this.queue.length, true);
  }

  private randomIndex() {
    if (this.queue.length < 2) return Math.max(0, this.index);
    let next = this.index;
    while (next === this.index) next = Math.floor(Math.random() * this.queue.length);
    return next;
  }

  private handleEnded() {
    if (this.mode === "repeat-one") {
      this.audio.currentTime = 0;
      void this.audio.play().catch(() => this.setPlayingState(false));
      return;
    }
    this.next();
  }

  private cycleMode() {
    const order: PlayMode[] = ["sequential", "repeat-one", "shuffle"];
    this.mode = order[(order.indexOf(this.mode) + 1) % order.length];
    try {
      localStorage.setItem(MODE_KEY, this.mode);
    } catch {
      // 忽略存储失败。
    }
    this.renderMode();
    this.hooks.notify(`播放模式：${PLAY_MODES.find((item) => item.id === this.mode)?.label ?? "顺序播放"}`);
  }

  private renderMode() {
    const button = this.root.querySelector<HTMLElement>('[data-music="mode"]');
    if (!button) return;
    const label = PLAY_MODES.find((item) => item.id === this.mode)?.label ?? "顺序播放";
    button.innerHTML = this.mode === "repeat-one" ? ICONS.repeatOne : this.mode === "shuffle" ? ICONS.shuffle : ICONS.sequential;
    button.title = label;
    button.setAttribute("aria-label", label);
    button.dataset.mode = this.mode;
  }

  /** 打开本地音频选择框，音乐页和浮窗都可以调用。 */
  importLocal() {
    this.root.querySelector<HTMLInputElement>("[data-music-file]")?.click();
  }

  private setPlayingState(playing: boolean) {
    this.root.dataset.playing = String(playing);
    this.root.querySelector("[data-music-state]")!.textContent = playing ? "播放中" : this.index >= 0 ? "已暂停" : "待播放";
    const toggle = this.root.querySelector<HTMLElement>('[data-music="toggle"]');
    if (toggle) {
      toggle.innerHTML = playing ? ICONS.pause : ICONS.play;
      toggle.title = playing ? "暂停" : "播放";
      toggle.setAttribute("aria-label", playing ? "暂停" : "播放");
    }
    this.hooks.onPlayingChange(playing);
  }

  private seekTo(event: PointerEvent) {
    const bar = event.currentTarget as HTMLElement;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    if (Number.isFinite(this.audio.duration) && this.audio.duration > 0) this.audio.currentTime = ratio * this.audio.duration;
    this.renderTime();
  }

  private seekBy(delta: number) {
    if (!Number.isFinite(this.audio.duration) || this.audio.duration <= 0) return;
    this.audio.currentTime = Math.min(this.audio.duration, Math.max(0, this.audio.currentTime + delta));
    this.renderTime();
  }

  private onInput(event: Event) {
    const input = event.target as HTMLInputElement;
    if (!input.matches("[data-music-volume]")) return;
    this.volume = Number(input.value) / 100;
    this.audio.volume = this.volume;
    this.renderVolume();
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify({ volume: this.volume }));
    } catch {
      // 忽略存储失败。
    }
  }

  private renderVolume() {
    const output = this.root.querySelector("[data-music-volume-text]");
    if (output) output.textContent = `${Math.round(this.volume * 100)}%`;
    const input = this.root.querySelector<HTMLInputElement>("[data-music-volume]");
    if (input) input.value = String(Math.round(this.volume * 100));
  }

  private renderCount() {
    const count = this.root.querySelector("[data-music-count]");
    if (count) count.textContent = String(this.queue.length).padStart(2, "0");
  }

  private renderTrack() {
    const track = this.currentTrack;
    this.root.querySelector("[data-music-title]")!.textContent = track?.title ?? "未选择曲目";
    this.root.querySelector("[data-music-meta]")!.textContent = track
      ? `${track.artist}${track.album ? ` · ${track.album}` : ""} · ${this.sourceLabel(track.source)}`
      : "选择来源后开始播放";
    const cover = this.root.querySelector<HTMLElement>("[data-music-cover]")!;
    if (track?.cover) {
      cover.innerHTML = `<img src="${coverUrl(track.cover)}" alt="" loading="lazy" />`;
    } else {
      cover.innerHTML = "<span>M</span>";
    }
    const favorite = this.root.querySelector<HTMLElement>('[data-music="favorite"]');
    if (favorite) {
      const active = track ? this.isFavorite(track.key) : false;
      favorite.innerHTML = active ? ICONS.heartFilled : ICONS.heart;
      favorite.title = active ? "取消收藏" : "收藏";
      favorite.setAttribute("aria-label", active ? "取消收藏" : "收藏");
      favorite.dataset.active = String(active);
    }
    this.renderTime();
    this.renderList();
  }

  private sourceLabel(source: MusicSource) {
    return source === "local" ? "本地" : source === "kugou" ? "酷狗音乐" : source === "qq" ? "QQ 音乐" : "网易云音乐";
  }

  private renderTime() {
    const now = this.root.querySelector("[data-music-now]");
    const total = this.root.querySelector("[data-music-total]");
    if (now) now.textContent = clock(this.audio.currentTime);
    if (total) total.textContent = clock(this.audio.duration);
    const bar = this.root.querySelector<HTMLElement>(".music-rule i");
    if (bar) bar.style.width = Number.isFinite(this.audio.duration) && this.audio.duration > 0 ? `${(this.audio.currentTime / this.audio.duration) * 100}%` : "0%";
  }

  private renderList() {
    const list = this.root.querySelector<HTMLElement>("[data-music-list]")!;
    list.hidden = !this.listOpen;
    this.renderCount();
    if (!this.listOpen) return;
    const queues = this.queueList();
    const tabs = queues
      .map(
        (item) => `<button data-music="queue" data-name="${escapeHtml(item.name)}" data-active="${item.name === this.queueName}">${escapeHtml(item.name)} <span>${String(item.count).padStart(2, "0")}</span></button>`,
      )
      .join("");
    const rows = this.queue.length
      ? this.queue
          .map((track, index) => `<div class="music-row" data-active="${index === this.index}">
              <button class="music-row-play" data-music="play-index" data-index="${index}">
                <span class="music-row-index">${String(index + 1).padStart(2, "0")}</span>
                <span class="music-row-text"><b>${escapeHtml(track.title)}</b><small>${escapeHtml(track.artist)}</small></span>
              </button>
              <button class="music-row-remove" data-music="remove" data-index="${index}" title="移除">×</button>
            </div>`)
          .join("")
      : '<div class="music-empty">这个歌单还没有曲目</div>';
    list.innerHTML = `<div class="music-queue-tabs">${tabs}</div><div class="music-rows">${rows}</div>${
      this.queueName === "本地音乐" ? '<div class="music-list-foot"><button data-music="import">导入本地音频</button></div>' : ""
    }`;
  }

  /* ---------- 本地导入与移除 ---------- */

  private async addFiles(files: FileList | null) {
    if (!files || !files.length) return;
    if (persistenceAvailable()) {
      let added = 0;
      for (const file of Array.from(files)) {
        if (!file.type.startsWith("audio/")) continue;
        try {
          const response = await fetch(
            `${persistenceEndpoints.music}?name=${encodeURIComponent(file.name)}&type=${encodeURIComponent(file.type || "audio/mpeg")}`,
            { method: "POST", body: file },
          );
          if (response.ok) added++;
        } catch {
          // 单个文件失败不影响其余文件。
        }
      }
      await this.load();
      if (added) this.hooks.notify(`已导入 ${added} 个音频文件`);
      else this.hooks.notify("导入失败，可能是文件格式不受支持");
      return;
    }
    try {
      const db = await openDb();
      const tx = db.transaction(STORE, "readwrite");
      for (const file of Array.from(files)) {
        if (!file.type.startsWith("audio/")) continue;
        tx.objectStore(STORE).add({ name: file.name.replace(/\.[^.]+$/, ""), type: file.type, size: file.size, addedAt: Date.now(), blob: file });
      }
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      await this.load();
      this.hooks.notify(`已导入 ${files.length} 个音频文件`);
    } catch {
      this.hooks.notify("导入失败，可能是浏览器存储空间不足");
    }
  }

  private toggleFavorite() {
    const track = this.currentTrack;
    if (!track) return;
    const exists = this.isFavorite(track.key);
    this.favorites = exists ? this.favorites.filter((item) => item.key !== track.key) : [track, ...this.favorites];
    try {
      localStorage.setItem(FAVORITE_KEY, JSON.stringify(this.favorites));
    } catch {
      // 忽略存储失败。
    }
    if (this.queueName === "收藏") this.queue = this.favorites;
    this.hooks.notify(exists ? "已取消收藏" : "已加入收藏");
    this.renderTrack();
  }

  private removeTrack(index: number) {
    const track = this.queue[index];
    if (!track) return;
    if (track.source !== "local") {
      this.queue.splice(index, 1);
      if (this.queueName === "收藏") {
        this.favorites = this.queue.slice();
        localStorage.setItem(FAVORITE_KEY, JSON.stringify(this.favorites));
      } else {
        this.sessions.set(this.queueName, this.queue);
      }
      if (index === this.index) {
        this.audio.pause();
        this.index = -1;
        this.setPlayingState(false);
      } else if (index < this.index) {
        this.index -= 1;
      }
      this.renderTrack();
      return;
    }
    void this.removeLocal(track, index);
  }

  private async removeLocal(track: MusicTrack, index: number) {
    if (persistenceAvailable() && track.id !== undefined) {
      try {
        await fetch(`${persistenceEndpoints.music}/${encodeURIComponent(String(track.id))}`, { method: "DELETE" });
        if (index === this.index) {
          this.audio.pause();
          this.setPlayingState(false);
          this.index = -1;
        }
        await this.load();
        this.hooks.notify("已移除这首音乐");
      } catch {
        this.hooks.notify("移除失败");
      }
      return;
    }
    if (track.id === undefined) return;
    try {
      const db = await openDb();
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(track.id);
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      if (index === this.index) {
        this.audio.pause();
        this.setPlayingState(false);
        this.index = -1;
      }
      await this.load();
      this.hooks.notify("已移除这首音乐");
    } catch {
      this.hooks.notify("移除失败");
    }
  }

  /* ---------- 浮窗 ---------- */

  private open() {
    if (this.openState) return;
    this.openState = true;
    this.root.hidden = false;
    this.placeDefault();
    requestAnimationFrame(() => {
      this.root.dataset.open = "true";
      this.root.querySelector<HTMLElement>('[data-music="toggle"]')?.focus({ preventScroll: true });
    });
    this.renderTrack();
    this.renderTime();
  }

  private close() {
    if (!this.openState) return;
    this.openState = false;
    this.root.dataset.open = "false";
    window.setTimeout(() => {
      if (!this.openState) this.root.hidden = true;
    }, 220);
  }

  toggle() {
    this.openState ? this.close() : this.open();
  }

  reveal() {
    this.open();
  }

  private placeDefault() {
    if (this.root.style.left) {
      this.clampPosition();
      return;
    }
    const width = this.root.getBoundingClientRect().width || 400;
    this.root.style.left = `${Math.max(24, this.stage.clientWidth - width - 59)}px`;
    this.root.style.top = `${Math.max(96, this.stage.clientHeight - 560)}px`;
  }

  private clampPosition() {
    const width = this.root.offsetWidth || 400;
    const height = this.root.offsetHeight || 320;
    const left = Math.min(Math.max(0, parseFloat(this.root.style.left || "0")), Math.max(0, this.stage.clientWidth - width));
    const top = Math.min(Math.max(0, parseFloat(this.root.style.top || "0")), Math.max(0, this.stage.clientHeight - height));
    this.root.style.left = `${left}px`;
    this.root.style.top = `${top}px`;
  }

  private bindDrag() {
    this.root.addEventListener("pointerdown", (event) => {
      const target = event.target as Element;
      if (!target.closest(".music-grip")) return;
      if (target.closest("button")) return;
      const pointer = event as PointerEvent;
      const startX = pointer.clientX;
      const startY = pointer.clientY;
      const rect = this.root.getBoundingClientRect();
      const stageRect = this.stage.getBoundingClientRect();
      const scale = stageRect.width / this.stage.clientWidth || 1;
      const originLeft = (rect.left - stageRect.left) / scale;
      const originTop = (rect.top - stageRect.top) / scale;
      this.dragging = true;
      this.root.setPointerCapture(pointer.pointerId);
      const move = (e: PointerEvent) => {
        this.root.style.left = `${originLeft + (e.clientX - startX) / scale}px`;
        this.root.style.top = `${originTop + (e.clientY - startY) / scale}px`;
      };
      const up = () => {
        this.dragging = false;
        this.root.releasePointerCapture(pointer.pointerId);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        this.clampPosition();
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    });
  }

  private onClick(event: Event) {
    const button = (event.target as Element).closest<HTMLElement>("[data-music]");
    if (!button) return;
    const action = button.dataset.music;
    if (action === "close") {
      this.close();
      return;
    }
    if (action === "toggle") {
      if (this.audio.paused) void this.play();
      else this.pause();
    }
    if (action === "next") this.next();
    if (action === "prev") this.prev();
    if (action === "back10") this.seekBy(-10);
    if (action === "fwd10") this.seekBy(10);
    if (action === "mode") this.cycleMode();
    if (action === "favorite") this.toggleFavorite();
    if (action === "import") this.importLocal();
    if (action === "page") this.hooks.onRequestPage?.();
    if (action === "list") {
      this.listOpen = !this.listOpen;
      this.renderList();
    }
    if (action === "queue" && button.dataset.name) this.openQueue(button.dataset.name);
    if (action === "play-index") {
      const index = Number(button.dataset.index ?? 0);
      if (index === this.index && !this.audio.paused) this.pause();
      else void this.select(index, true);
      this.listOpen = false;
      this.renderList();
    }
    if (action === "remove") {
      this.removeTrack(Number(button.dataset.index ?? -1));
      return;
    }
    this.hooks.play("ui-tick");
  }
}
