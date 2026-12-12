import { persistenceAvailable, persistenceEndpoints } from "./persist";

const DB_NAME = "rhine-music";
const STORE = "tracks";
const STATE_KEY = "rhine-music-state";

interface TrackRecord {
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

export class MusicPlayer {
  private root: HTMLElement;
  private audio = new Audio();
  private tracks: TrackRecord[] = [];
  private index = -1;
  private objectUrl?: string;
  private dragging = false;
  private openState = false;
  private listOpen = false;
  private volume = 0.7;

  constructor(
    private stage: HTMLElement,
    private hooks: {
      notify: (message: string) => void;
      play: (sound: "ui-tick" | "confirm") => void;
      onPlayingChange: (playing: boolean) => void;
    },
  ) {
    stage.insertAdjacentHTML(
      "beforeend",
      `<aside class="music-player" role="region" aria-label="本地音乐" data-open="false" hidden>
        <div class="music-grip" data-music="grip">
          <div class="music-kicker"><span>LOCAL MUSIC</span><b data-music-state>待播放</b></div>
          <button data-music="close" aria-label="关闭播放器">×</button>
        </div>
        <div class="music-title" data-music-title>未选择曲目</div>
        <div class="music-meta" data-music-meta>从本地导入音频文件开始</div>
        <div class="music-rule" data-music-seek role="slider" aria-label="播放进度"><i></i></div>
        <div class="music-time"><span data-music-now>00:00</span><span data-music-total>00:00</span></div>
        <div class="music-controls">
          <button data-music="prev" aria-label="上一首">‹</button>
          <button class="primary" data-music="toggle">播放</button>
          <button data-music="next" aria-label="下一首">›</button>
          <button data-music="list">列表 <span data-music-count>00</span></button>
          <button data-music="import">导入</button>
        </div>
        <div class="music-volume"><span>音量</span><input type="range" min="0" max="100" value="70" data-music-volume aria-label="音量" /><output data-music-volume-text>70%</output></div>
        <p class="music-note">本地音乐播放时会自动暂停环境配乐，暂停后恢复。</p>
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
    this.audio.addEventListener("ended", () => this.next());
    this.audio.addEventListener("error", () => {
      if (this.index >= 0) this.hooks.notify("这个音频无法播放，试试其他格式");
      this.setPlayingState(false);
    });
    window.addEventListener("resize", () => {
      if (this.openState) this.clampPosition();
    });
    this.restoreState();
    void this.load();
  }

  get isOpen() {
    return this.openState;
  }

  private restoreState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STATE_KEY) ?? "null") as { volume?: number } | null;
      if (typeof saved?.volume === "number") this.volume = Math.max(0, Math.min(1, saved.volume));
    } catch {
      // 默认音量。
    }
    this.audio.volume = this.volume;
    const input = this.root.querySelector<HTMLInputElement>("[data-music-volume]");
    if (input) input.value = String(Math.round(this.volume * 100));
    this.renderVolume();
  }

  private persist() {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify({ volume: this.volume }));
    } catch {
      // 忽略存储失败。
    }
  }

  private async load() {
    if (persistenceAvailable()) {
      try {
        const response = await fetch(persistenceEndpoints.music, { cache: "no-store" });
        if (response.ok) {
          const list = (await response.json()) as { id: string; name: string; type: string; size: number; addedAt: number }[];
          this.tracks = list.map((item) => ({
            ...item,
            url: `${persistenceEndpoints.music}/${encodeURIComponent(item.id)}`,
          }));
          this.renderCount();
          this.renderList();
          if (this.tracks.length) this.select(0, false);
          return;
        }
      } catch {
        // 服务器不可用时退回 IndexedDB。
      }
    }
    try {
      const db = await openDb();
      const tx = db.transaction(STORE, "readonly");
      const all = await requestResult(tx.objectStore(STORE).getAll() as IDBRequest<TrackRecord[]>);
      this.tracks = all;
      db.close();
      this.renderCount();
      this.renderList();
      if (this.tracks.length) {
        this.select(0, false);
      }
    } catch {
      this.hooks.notify("浏览器不支持本地音乐存储");
    }
  }

  private async addFiles(files: FileList | null) {
    if (!files || !files.length) return;
    if (persistenceAvailable()) {
      const start = this.tracks.length;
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
      if (added) {
        this.playIndex(start);
        this.hooks.notify(`已导入 ${added} 个音频文件（已写入 data/music）`);
      } else {
        this.hooks.notify("导入失败，可能是文件格式不受支持");
      }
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
      const firstNew = this.tracks.length;
      await this.load();
      this.playIndex(firstNew);
      this.hooks.notify(`已导入 ${files.length} 个音频文件`);
    } catch {
      this.hooks.notify("导入失败，可能是浏览器存储空间不足");
    }
  }

  private select(index: number, autoplay = false) {
    if (index < 0 || index >= this.tracks.length) return;
    this.index = index;
    const track = this.tracks[index];
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = undefined;
    }
    if (track.url) {
      this.audio.src = track.url;
    } else if (track.blob) {
      this.objectUrl = URL.createObjectURL(track.blob);
      this.audio.src = this.objectUrl;
    }
    this.audio.load();
    this.renderTrack();
    if (autoplay) void this.play();
  }

  private async play() {
    if (this.index < 0) {
      if (!this.tracks.length) {
        this.hooks.notify("先导入本地音频");
        return;
      }
      this.select(0);
    }
    try {
      await this.audio.play();
      this.setPlayingState(true);
    } catch {
      this.hooks.notify("浏览器阻止了播放，请再点一次播放");
      this.setPlayingState(false);
    }
  }

  private playIndex(index: number) {
    if (!this.tracks.length) return;
    const target = ((index % this.tracks.length) + this.tracks.length) % this.tracks.length;
    this.select(target, true);
  }

  private pause() {
    this.audio.pause();
    this.setPlayingState(false);
  }

  private next() {
    if (!this.tracks.length) return;
    this.playIndex(this.index + 1);
  }

  private prev() {
    if (!this.tracks.length) return;
    this.playIndex(this.index - 1);
  }

  private setPlayingState(playing: boolean) {
    this.root.dataset.playing = String(playing);
    this.root.querySelector("[data-music-state]")!.textContent = playing ? "播放中" : this.index >= 0 ? "已暂停" : "待播放";
    this.root.querySelector('[data-music="toggle"]')!.textContent = playing ? "暂停" : "播放";
    this.hooks.onPlayingChange(playing);
  }

  private seekTo(event: PointerEvent) {
    const bar = event.currentTarget as HTMLElement;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    if (Number.isFinite(this.audio.duration) && this.audio.duration > 0) this.audio.currentTime = ratio * this.audio.duration;
    this.renderTime();
  }

  private onInput(event: Event) {
    const input = event.target as HTMLInputElement;
    if (!input.matches("[data-music-volume]")) return;
    this.volume = Number(input.value) / 100;
    this.audio.volume = this.volume;
    this.renderVolume();
    this.persist();
  }

  private renderVolume() {
    const output = this.root.querySelector("[data-music-volume-text]");
    if (output) output.textContent = `${Math.round(this.volume * 100)}%`;
  }

  private renderCount() {
    const count = this.root.querySelector("[data-music-count]");
    if (count) count.textContent = String(this.tracks.length).padStart(2, "0");
  }

  private renderTrack() {
    const track = this.tracks[this.index];
    this.root.querySelector("[data-music-title]")!.textContent = track?.name ?? "未选择曲目";
    this.root.querySelector("[data-music-meta]")!.textContent = track
      ? `${(track.size / 1024 / 1024).toFixed(1)} MB · ${track.type.replace("audio/", "").toUpperCase()} · 本地文件`
      : "从本地导入音频文件开始";
    this.renderTime();
    this.renderList();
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
    if (!this.listOpen) return;
    list.innerHTML = this.tracks.length
      ? this.tracks
          .map(
            (track, index) => `<div class="music-row" data-active="${index === this.index}">
              <button class="music-row-play" data-music="play-index" data-index="${index}"><span>${String(index + 1).padStart(2, "0")}</span>${escapeText(track.name)}</button>
              <button class="music-row-remove" data-music="remove" data-index="${index}" title="移除">×</button>
            </div>`,
          )
          .join("")
      : '<div class="music-empty">还没有本地音乐</div>';
  }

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

  private placeDefault() {
    if (this.root.style.left) {
      this.clampPosition();
      return;
    }
    const width = this.root.getBoundingClientRect().width || 380;
    this.root.style.left = `${Math.max(24, this.stage.clientWidth - width - 59)}px`;
    this.root.style.top = `${Math.max(120, this.stage.clientHeight - 520)}px`;
  }

  private clampPosition() {
    const width = this.root.offsetWidth || 380;
    const height = this.root.offsetHeight || 300;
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
    if (action === "import") this.root.querySelector<HTMLInputElement>("[data-music-file]")?.click();
    if (action === "list") {
      this.listOpen = !this.listOpen;
      this.renderList();
    }
    if (action === "play-index") this.playIndex(Number(button.dataset.index ?? 0));
    if (action === "remove") {
      void this.removeTrack(Number(button.dataset.index ?? -1));
      return;
    }
    this.hooks.play("ui-tick");
  }

  private async removeTrack(index: number) {
    const track = this.tracks[index];
    if (!track) return;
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
}

const escapeText = (text: string) => text.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch);
