import { escapeHtml } from "./html";
import type { MusicPlayer, MusicTrack } from "./music";
import {
  accountInfo,
  bridgeStatus,
  detailOnline,
  discoverOnline,
  likedSongs,
  loginBegin,
  loginPoll,
  logoutProvider,
  searchOnline,
  userPlaylists,
  type BridgeStatus,
  type OnlineProvider,
  type OnlineTrack,
} from "./online-music";

export type PageTab = "search" | "discover" | "playlists" | "account";
type MusicSource = "local" | OnlineProvider;
type SearchKind = "song" | "playlist" | "album" | "artist";

const SOURCE_KEY = "rhine-music-source";
const SOURCE_LABEL: Record<MusicSource, string> = { local: "本地", kugou: "酷狗音乐", qq: "QQ 音乐", netease: "网易云音乐" };
const SOURCE_LIST: MusicSource[] = ["local", "kugou", "qq", "netease"];
const SEARCH_KINDS: { id: SearchKind; label: string }[] = [
  { id: "song", label: "歌曲" },
  { id: "playlist", label: "歌单" },
  { id: "album", label: "专辑" },
  { id: "artist", label: "歌手" },
];
const DISCOVER_TABS: Record<OnlineProvider, { id: string; label: string }[]> = {
  kugou: [
    { id: "daily", label: "每日推荐" },
    { id: "playlists", label: "推荐歌单" },
    { id: "charts", label: "排行榜" },
    { id: "albums", label: "新专辑" },
  ],
  qq: [
    { id: "daily", label: "每日 30 首" },
    { id: "guess", label: "猜你喜欢" },
    { id: "charts", label: "排行榜" },
    { id: "new-songs", label: "新歌速递" },
  ],
  netease: [
    { id: "daily", label: "每日推荐" },
    { id: "playlists", label: "推荐歌单" },
    { id: "charts", label: "排行榜" },
    { id: "albums", label: "新专辑" },
  ],
};
const KIND_LABEL: Record<string, string> = { song: "", playlist: "歌单", album: "专辑", artist: "歌手" };
const LOGIN_METHODS: Record<OnlineProvider, { id: string; label: string }[]> = {
  kugou: [{ id: "qr", label: "酷狗 App 扫码" }],
  qq: [
    { id: "qr", label: "手机 QQ 扫码" },
    { id: "wechat", label: "微信扫码" },
  ],
  netease: [{ id: "qr", label: "网易云音乐 App 扫码" }],
};
const DETAIL_LIMIT = 300;

const clock = (ms: number) => {
  if (!Number.isFinite(ms) || ms <= 0) return "--:--";
  const total = Math.floor(ms / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

/** 把线上条目转换成播放器能直接使用的曲目。 */
const toMusicTracks = (tracks: OnlineTrack[], source: OnlineProvider): MusicTrack[] =>
  tracks.map((track) => ({
    key: track.key,
    source,
    kind: track.kind,
    title: track.title,
    artist: track.artist,
    album: track.album || undefined,
    cover: track.cover || undefined,
    id: track.id,
    duration: track.duration,
    raw: track,
  }));

interface DetailState {
  name: string;
  title: string;
  subtitle: string;
  description: string;
  tracks: MusicTrack[];
  truncated: boolean;
}

export class MusicPage {
  private root: HTMLElement;
  private body: HTMLElement;
  private tab: PageTab = "search";
  private source: MusicSource = "local";
  private status: BridgeStatus | null = null;
  private searchKind: SearchKind = "song";
  private query = "";
  private results: MusicTrack[] = [];
  private searching = false;
  private notice = "";
  private discoverTab = "playlists";
  private discoverItems: MusicTrack[] = [];
  private discoverLoading = false;
  private detail: DetailState | null = null;
  private detailLoading = false;
  private loginToken = "";
  private loginImage = "";
  private loginLink = "";
  private loginHint = "";
  private loginTimer?: number;
  private accountName = "";
  private accountPlaylists: MusicTrack[] = [];
  private likedList: MusicTrack[] = [];
  private libraryLoading = false;
  private openState = false;

  constructor(
    private stage: HTMLElement,
    private hooks: {
      notify: (message: string) => void;
      play: (sound: "ui-tick" | "confirm") => void;
      player: MusicPlayer;
    },
  ) {
    const stored = localStorage.getItem(SOURCE_KEY);
    if (stored === "local" || stored === "kugou" || stored === "qq" || stored === "netease") this.source = stored;
    stage.insertAdjacentHTML(
      "beforeend",
      `<section class="music-page" aria-label="音乐" role="dialog" aria-modal="true" data-open="false" hidden>
        <div class="music-page-top">
          <div class="music-page-title"><h1>MUSIC</h1><p>音乐 / 在线来源、搜索与登录</p></div>
          <button class="music-page-close" data-page="close">CLOSE <span>×</span></button>
        </div>
        <div class="music-page-body">
          <div class="music-source-row" role="tablist" aria-label="音乐来源">
            ${SOURCE_LIST.map(
              (source) => `<button data-page="source" data-source="${source}" aria-pressed="${source === this.source}">${SOURCE_LABEL[source]}</button>`,
            ).join("")}
            <span class="music-source-note" data-source-note></span>
          </div>
          <nav class="music-page-tabs" aria-label="音乐页面">
            <button data-page="tab" data-ptab="search" aria-selected="${this.tab === "search"}">搜索</button>
            <button data-page="tab" data-ptab="discover" aria-selected="${this.tab === "discover"}">推荐</button>
            <button data-page="tab" data-ptab="playlists" aria-selected="${this.tab === "playlists"}">歌单</button>
            <button data-page="tab" data-ptab="account" aria-selected="${this.tab === "account"}">账号</button>
          </nav>
          <div class="music-page-view" data-page-view></div>
        </div>
      </section>`,
    );
    this.root = stage.querySelector(".music-page")!;
    this.body = this.root.querySelector("[data-page-view]")!;
    this.root.addEventListener("click", (event) => this.onClick(event));
    this.root.addEventListener("submit", (event) => {
      event.preventDefault();
      void this.runSearch();
    });
    this.root.addEventListener("input", (event) => {
      const input = event.target as HTMLInputElement;
      if (input.matches("[data-page-search]")) this.query = input.value;
    });
    void this.refreshStatus();
  }

  get isOpen() {
    return this.openState;
  }

  open(tab?: PageTab) {
    if (tab) this.tab = tab;
    this.openState = true;
    this.root.hidden = false;
    requestAnimationFrame(() => (this.root.dataset.open = "true"));
    this.render();
    void this.refreshStatus();
    if (this.tab === "playlists" && this.isOnline()) void this.loadLibrary();
  }

  close() {
    if (!this.openState) return;
    this.openState = false;
    this.root.dataset.open = "false";
    this.stopPolling();
    window.setTimeout(() => {
      if (!this.openState) this.root.hidden = true;
    }, 200);
  }

  /** 播放失败时把原因留在页面上，方便直接去登录或换一首。 */
  showError(message: string) {
    if (!this.openState) return;
    this.notice = message;
    this.render();
  }

  private isOnline() {
    return this.source !== "local";
  }

  private provider() {
    return this.source as OnlineProvider;
  }

  private async refreshStatus() {
    this.status = await bridgeStatus();
    this.render();
  }

  private setSource(source: MusicSource) {
    if (source === this.source) return;
    this.source = source;
    localStorage.setItem(SOURCE_KEY, source);
    this.results = [];
    this.discoverItems = [];
    this.detail = null;
    this.notice = "";
    this.query = "";
    this.accountPlaylists = [];
    this.likedList = [];
    this.loginToken = "";
    this.loginImage = "";
    this.loginLink = "";
    this.loginHint = "";
    this.stopPolling();
    this.root.querySelectorAll<HTMLElement>("[data-page='source']").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.source === source));
    });
    if (this.tab === "playlists" && source !== "local") void this.loadLibrary();
    this.render();
    void this.refreshStatus();
  }

  /* ---------- 搜索与推荐 ---------- */

  private async runSearch() {
    const input = this.root.querySelector<HTMLInputElement>("[data-page-search]");
    const query = (input?.value ?? this.query).trim();
    if (!query) return;
    if (!this.isOnline()) return;
    this.query = query;
    this.searching = true;
    this.notice = "";
    this.detail = null;
    this.results = [];
    this.render();
    try {
      const page = await searchOnline(this.provider(), query, this.searchKind);
      this.results = toMusicTracks(page.tracks, this.provider());
      if (!this.results.length) this.notice = page.notice || "没有找到匹配的内容";
    } catch (error) {
      this.notice = (error as Error).message;
    } finally {
      this.searching = false;
      this.render();
    }
  }

  private async loadDiscover(tab = this.discoverTab) {
    if (!this.isOnline()) return;
    this.discoverTab = tab;
    this.discoverLoading = true;
    this.notice = "";
    this.detail = null;
    this.discoverItems = [];
    this.render();
    try {
      const page = await discoverOnline(this.provider(), tab);
      this.discoverItems = toMusicTracks(page.tracks, this.provider());
      if (!this.discoverItems.length) this.notice = "这个栏目暂时没有内容";
    } catch (error) {
      this.notice = (error as Error).message;
    } finally {
      this.discoverLoading = false;
      this.render();
    }
  }

  private async loadLibrary() {
    if (!this.isOnline()) return;
    this.libraryLoading = true;
    this.render();
    try {
      const [playlists, liked] = await Promise.all([
        userPlaylists(this.provider()).catch(() => []),
        likedSongs(this.provider()).catch(() => []),
      ]);
      this.accountPlaylists = toMusicTracks(playlists, this.provider());
      this.likedList = toMusicTracks(liked, this.provider());
    } finally {
      this.libraryLoading = false;
      this.render();
    }
  }

  /* ---------- 歌单详情 ---------- */

  private async openDetail(track: MusicTrack) {
    if (!this.isOnline() || !track.raw) return;
    this.detailLoading = true;
    this.detail = { name: track.title, title: track.title, subtitle: track.artist, description: "", tracks: [], truncated: false };
    this.notice = "";
    this.render();
    try {
      const result = await detailOnline(this.provider(), track.raw as OnlineTrack);
      const description = String((result.entity.raw as Record<string, unknown>).description ?? "");
      const truncated = result.tracks.length > DETAIL_LIMIT;
      this.detail = {
        name: track.title,
        title: result.entity.title,
        subtitle: [track.artist, result.entity.album].filter(Boolean).join(" · "),
        description,
        tracks: toMusicTracks(truncated ? result.tracks.slice(0, DETAIL_LIMIT) : result.tracks, this.provider()),
        truncated,
      };
      if (!this.detail.tracks.length) this.notice = "这个条目里没有可以播放的曲目";
    } catch (error) {
      this.detail = null;
      this.notice = (error as Error).message;
    } finally {
      this.detailLoading = false;
      this.render();
    }
  }

  private playDetail(index = 0) {
    if (!this.detail || !this.detail.tracks.length) return;
    this.playTracks(this.detail.name, this.detail.tracks, index);
  }

  private playTracks(name: string, tracks: MusicTrack[], index: number) {
    if (!tracks.length) return;
    this.hooks.player.playTracks(name, tracks, index);
    this.hooks.player.reveal();
    this.hooks.play("confirm");
  }

  /* ---------- 登录 ---------- */

  private async beginLogin(method: string) {
    if (!this.isOnline()) return;
    this.loginHint = "正在获取二维码";
    this.loginImage = "";
    this.loginLink = "";
    this.loginToken = "";
    this.render();
    try {
      const result = await loginBegin(this.provider(), method);
      // 有的来源只返回二维码链接（网易云），这时让用户在新窗口里扫码。
      if (!result.token || (!result.qrImage && !result.qrText)) throw new Error("二维码生成失败");
      this.loginToken = result.token;
      this.loginImage = result.qrImage;
      this.loginLink = result.qrImage ? "" : result.qrText;
      this.loginHint = this.loginLink ? "打开登录页后用手机扫码" : "请使用手机扫描二维码";
      this.render();
      this.startPolling(result.token);
    } catch (error) {
      this.loginHint = "";
      this.hooks.notify((error as Error).message);
      this.render();
    }
  }

  private startPolling(token: string) {
    this.stopPolling();
    const started = Date.now();
    this.loginTimer = window.setInterval(() => {
      if (Date.now() - started > 300000) {
        this.stopPolling();
        this.loginHint = "二维码已过期，请重新生成";
        this.loginImage = "";
        this.loginLink = "";
        this.loginToken = "";
        this.render();
        return;
      }
      void loginPoll(this.provider(), token)
        .then((result) => {
          if (result.status === "confirmed" || result.code === 803) {
            this.stopPolling();
            this.loginHint = "登录成功";
            this.loginImage = "";
            this.loginLink = "";
            this.loginToken = "";
            this.hooks.notify("音乐账号已登录");
            this.hooks.play("confirm");
            void this.refreshStatus();
            void this.loadLibrary();
            void this.loadAccount();
            return;
          }
          if (result.status === "scanned") {
            this.loginHint = "已扫描，请在手机上确认";
            this.render();
            return;
          }
          if (result.status === "expired") {
            this.stopPolling();
            this.loginHint = "二维码已过期，请重新生成";
            this.loginImage = "";
            this.loginLink = "";
            this.loginToken = "";
            this.render();
          }
        })
        .catch(() => {
          // 单次轮询失败不打断整个等待过程。
        });
    }, 1500);
  }

  private stopPolling() {
    if (this.loginTimer) window.clearInterval(this.loginTimer);
    this.loginTimer = undefined;
  }

  private async signOut() {
    if (!this.isOnline()) return;
    await logoutProvider(this.provider());
    this.accountName = "";
    this.loginHint = "";
    this.loginImage = "";
    this.loginLink = "";
    this.accountPlaylists = [];
    this.likedList = [];
    this.stopPolling();
    this.hooks.notify("已退出音乐账号");
    await this.refreshStatus();
  }

  private async loadAccount() {
    if (!this.isOnline() || !this.status?.loggedIn[this.provider()]) return;
    try {
      const info = await accountInfo(this.provider());
      this.accountName = info.nickname || "已登录";
      this.render();
    } catch {
      this.accountName = "已登录";
      this.render();
    }
  }

  /* ---------- 事件 ---------- */

  private onClick(event: Event) {
    const target = (event.target as Element).closest<HTMLElement>("[data-page]");
    if (!target) return;
    const action = target.dataset.page;
    if (action === "close") {
      this.close();
      return;
    }
    if (action === "source" && target.dataset.source) {
      this.setSource(target.dataset.source as MusicSource);
      return;
    }
    if (action === "tab" && target.dataset.ptab) {
      this.tab = target.dataset.ptab as PageTab;
      this.detail = null;
      this.notice = "";
      this.root.querySelectorAll<HTMLElement>("[data-page='tab']").forEach((button) => {
        button.setAttribute("aria-selected", String(button.dataset.ptab === this.tab));
      });
      if (this.tab === "discover" && this.isOnline() && !this.discoverItems.length) void this.loadDiscover(this.discoverTab);
      if (this.tab === "playlists" && this.isOnline()) void this.loadLibrary();
      if (this.tab === "account" && this.isOnline()) void this.loadAccount();
      this.render();
      return;
    }
    if (action === "search-kind" && target.dataset.kind) {
      this.searchKind = target.dataset.kind as SearchKind;
      this.render();
      return;
    }
    if (action === "discover-tab" && target.dataset.dtab) {
      void this.loadDiscover(target.dataset.dtab);
      return;
    }
    if (action === "item" && target.dataset.index) {
      this.openItem(Number(target.dataset.index), target.dataset.scope);
      return;
    }
    if (action === "detail-back") {
      this.detail = null;
      this.notice = "";
      this.render();
      return;
    }
    if (action === "detail-play") {
      this.playDetail(0);
      return;
    }
    if (action === "detail-shuffle") {
      if (this.detail?.tracks.length) this.playDetail(Math.floor(Math.random() * this.detail.tracks.length));
      return;
    }
    if (action === "play-liked") {
      if (this.likedList.length) this.playTracks("喜欢的歌曲", this.likedList, 0);
      else this.hooks.notify("登录后才有喜欢的歌曲");
      return;
    }
    if (action === "queue" && target.dataset.name) {
      this.hooks.player.openQueue(target.dataset.name);
      this.hooks.player.reveal();
      this.hooks.notify(`已切换到歌单：${target.dataset.name}`);
      return;
    }
    if (action === "login" && target.dataset.method) {
      void this.beginLogin(target.dataset.method);
      return;
    }
    if (action === "logout") {
      void this.signOut();
      return;
    }
    if (action === "player") {
      this.hooks.player.reveal();
      this.hooks.play("ui-tick");
      return;
    }
    if (action === "import") {
      this.hooks.player.importLocal();
      this.hooks.play("ui-tick");
      return;
    }
  }

  private listFor(scope: string | undefined) {
    if (scope === "detail") return this.detail?.tracks ?? [];
    if (scope === "discover") return this.discoverItems;
    if (scope === "library") return this.accountPlaylists;
    return this.results;
  }

  private openItem(index: number, scope?: string) {
    const list = this.listFor(scope);
    const track = list[index];
    if (!track) return;
    if (track.kind && track.kind !== "song") {
      void this.openDetail(track);
      return;
    }
    const songs = list.filter((item) => !item.kind || item.kind === "song");
    const name =
      scope === "detail"
        ? this.detail?.name ?? "在线歌单"
        : scope === "library"
          ? "我的歌单"
          : scope === "discover"
            ? `推荐 · ${DISCOVER_TABS[this.provider()]?.find((item) => item.id === this.discoverTab)?.label ?? "在线音乐"}`
            : `搜索 · ${this.query}`;
    this.playTracks(name, songs, Math.max(0, songs.findIndex((item) => item.key === track.key)));
  }

  /* ---------- 渲染 ---------- */

  private render() {
    if (!this.openState) return;
    this.renderSourceNote();
    const view = this.detail
      ? this.detailMarkup()
      : this.tab === "search"
        ? this.searchMarkup()
        : this.tab === "discover"
          ? this.discoverMarkup()
          : this.tab === "playlists"
            ? this.playlistsMarkup()
            : this.accountMarkup();
    this.body.innerHTML = `${this.noticeMarkup()}${view}`;
  }

  private renderSourceNote() {
    const note = this.root.querySelector<HTMLElement>("[data-source-note]");
    if (!note) return;
    if (this.source === "local") {
      note.textContent = "本地文件";
      return;
    }
    if (!this.status) {
      note.textContent = "正在连接";
      return;
    }
    if (!this.status.available) {
      note.textContent = "在线音乐需要在 npm run dev 下运行";
      return;
    }
    if (!this.status.plugins.includes(this.source)) {
      note.textContent = "本机没有找到这个来源的插件";
      return;
    }
    note.textContent = this.status.loggedIn[this.provider()] ? "已登录" : "未登录";
  }

  private noticeMarkup() {
    if (!this.notice) return "";
    const needsLogin = this.isOnline() && /401|登录|音源|播放地址/.test(this.notice);
    return `<div class="music-page-notice"><span>${escapeHtml(this.notice)}</span>${
      needsLogin ? '<button data-page="tab" data-ptab="account">去账号登录</button>' : ""
    }</div>`;
  }

  private listMarkup(tracks: MusicTrack[], empty: string, scope: string) {
    if (!tracks.length) return empty ? `<div class="music-page-empty">${empty}</div>` : "";
    return `<div class="music-page-list">${tracks
      .map(
        (track, index) => `<div class="music-page-row">
          <span class="music-page-row-index">${String(index + 1).padStart(2, "0")}</span>
          <button class="music-page-row-main" data-page="item" data-index="${index}" data-scope="${scope}">
            <b>${escapeHtml(track.title)}</b>
            <small>${escapeHtml(track.artist)}${track.album ? ` · ${escapeHtml(track.album)}` : ""}</small>
          </button>
          <span class="music-page-row-kind">${KIND_LABEL[track.kind ?? "song"] ?? ""}</span>
          <span class="music-page-row-time">${clock(track.duration ?? 0)}</span>
        </div>`,
      )
      .join("")}</div>`;
  }

  private searchMarkup() {
    const unavailable = this.status !== null && !this.status.available;
    const kinds = SEARCH_KINDS.map(
      (kind) => `<button data-page="search-kind" data-kind="${kind.id}" aria-pressed="${kind.id === this.searchKind}">${kind.label}</button>`,
    ).join("");
    if (!this.isOnline()) {
      const count = this.hooks.player.queueList().find((item) => item.name === "本地音乐")?.count ?? 0;
      return `<div class="music-page-text">
        <p class="music-page-line">本地音乐库共有 ${count} 首曲目。</p>
        <p class="music-page-hint">导入的音频会保存到 data/music/，也可以把来源切到酷狗音乐、QQ 音乐或网易云音乐在线播放。</p>
        <div class="music-detail-actions">
          <button class="music-page-action" data-page="import">导入本地音频</button>
          <button class="music-page-action" data-page="player">打开播放器</button>
        </div>
      </div>`;
    }
    return `<form class="music-search" data-page-search-form>
        <input data-page-search type="search" placeholder="搜索${SEARCH_KINDS.find((kind) => kind.id === this.searchKind)?.label ?? "音乐"}" value="${escapeHtml(this.query)}" ${unavailable ? "disabled" : ""} />
        <button type="submit">搜索</button>
      </form>
      <div class="music-search-kinds">${kinds}</div>
      ${unavailable ? '<p class="music-page-hint">在线音乐接口没有启动。请用 npm run dev 打开页面，并确认本机已安装 RhineMusicDatabase 插件。</p>' : ""}
      ${this.searching ? '<div class="music-page-loading">正在检索</div>' : this.listMarkup(this.results, this.notice ? "" : "输入关键词后开始搜索", "search")}`;
  }

  private discoverMarkup() {
    if (!this.isOnline()) return '<div class="music-page-empty">在线来源才有每日推荐与榜单</div>';
    const tabs = DISCOVER_TABS[this.provider()] ?? [];
    return `<div class="music-discover-tabs">${tabs
      .map((item) => `<button data-page="discover-tab" data-dtab="${item.id}" aria-pressed="${item.id === this.discoverTab}">${item.label}</button>`)
      .join("")}</div>
      ${this.discoverLoading ? '<div class="music-page-loading">正在载入</div>' : this.listMarkup(this.discoverItems, this.notice ? "" : "这个栏目暂时没有内容", "discover")}`;
  }

  private detailMarkup() {
    if (!this.detail) return '<div class="music-page-empty">没有选中内容</div>';
    const detail = this.detail;
    if (this.detailLoading) return '<div class="music-page-loading">正在读取曲目</div>';
    return `<button class="music-page-back" data-page="detail-back">← 返回上一页</button>
      <div class="music-detail">
        <h2>${escapeHtml(detail.title)}</h2>
        <p class="music-detail-meta">${escapeHtml(detail.subtitle)}${detail.tracks.length ? ` · ${detail.tracks.length} 首` : ""}${
          detail.truncated ? `（只列出前 ${DETAIL_LIMIT} 首）` : ""
        }</p>
        ${detail.description ? `<p class="music-detail-desc">${escapeHtml(detail.description)}</p>` : ""}
        <div class="music-detail-actions">
          <button class="music-page-action" data-page="detail-play">播放全部</button>
          <button class="music-page-action" data-page="detail-shuffle">随机播放</button>
        </div>
      </div>
      ${this.listMarkup(detail.tracks, "这个条目里没有可以播放的曲目", "detail")}`;
  }

  private playlistsMarkup() {
    const queues = this.hooks.player.queueList();
    const local = queues.length
      ? queues
          .map(
            (item) => `<button class="music-page-row music-page-row-button" data-page="queue" data-name="${escapeHtml(item.name)}">
              <span class="music-page-row-main"><b>${escapeHtml(item.name)}</b><small>播放器里的歌单</small></span>
              <span class="music-page-row-kind">${String(item.count).padStart(2, "0")} 首</span>
            </button>`,
          )
          .join("")
      : '<div class="music-page-empty">播放器里还没有歌单，播放几首之后这里会出现搜索、推荐和收藏。</div>';
    const online = !this.isOnline()
      ? '<p class="music-page-hint">切换到在线来源后，可以读取账号里的歌单和喜欢的歌曲。</p>'
      : this.libraryLoading
        ? '<div class="music-page-loading">正在读取账号歌单</div>'
        : !this.status?.loggedIn[this.provider()]
          ? `<p class="music-page-hint">登录 ${SOURCE_LABEL[this.source]} 后，这里会列出你的歌单和喜欢的歌曲。</p>
             <button class="music-page-action" data-page="tab" data-ptab="account">去账号登录</button>`
          : `<div class="music-page-list">
              <button class="music-page-row music-page-row-button" data-page="play-liked">
                <span class="music-page-row-main"><b>喜欢的歌曲</b><small>账号收藏</small></span>
                <span class="music-page-row-kind">${String(this.likedList.length).padStart(2, "0")} 首</span>
              </button>
              ${this.accountPlaylists
                .map(
                  (playlist, index) => `<div class="music-page-row">
                    <span class="music-page-row-index">${String(index + 1).padStart(2, "0")}</span>
                    <button class="music-page-row-main" data-page="item" data-index="${index}" data-scope="library">
                      <b>${escapeHtml(playlist.title)}</b>
                      <small>${escapeHtml(playlist.artist || "我的歌单")}</small>
                    </button>
                    <span class="music-page-row-kind">歌单</span>
                  </div>`,
                )
                .join("")}
            </div>`;
    return `<h3 class="music-page-sub">本机歌单</h3>
      <div class="music-page-list">${local}</div>
      <h3 class="music-page-sub">${this.isOnline() ? `${SOURCE_LABEL[this.source]}账号` : "在线账号"}</h3>
      ${online}`;
  }

  private accountMarkup() {
    if (!this.isOnline()) {
      return `<div class="music-page-text">
        <p class="music-page-line">本地音乐不需要账号。</p>
        <p class="music-page-hint">把来源切到酷狗音乐或 QQ 音乐，即可在这里扫码登录。</p>
      </div>`;
    }
    const logged = this.status?.loggedIn[this.provider()] ?? false;
    if (logged) {
      return `<div class="music-account">
        <div class="music-account-name">${escapeHtml(this.accountName || "已登录")}</div>
        <p class="music-page-hint">${SOURCE_LABEL[this.source]} 账号已登录，登录凭据保存在 data/musicbridge 目录。</p>
        <button class="music-page-action" data-page="logout">退出登录</button>
      </div>`;
    }
    const methods = LOGIN_METHODS[this.provider()];
    return `<div class="music-account">
      ${this.loginImage
        ? `<img class="music-login-qr" src="${this.loginImage}" alt="登录二维码" />
           <p class="music-page-hint">${escapeHtml(this.loginHint)}</p>`
        : this.loginLink
          ? `<p class="music-page-line">${escapeHtml(this.loginHint)}</p>
             <a class="music-page-action" href="${escapeHtml(this.loginLink)}" target="_blank" rel="noopener">打开扫码登录页 ↗</a>
             <p class="music-page-hint">扫码确认后，这个页面会自动变成已登录。</p>`
          : `<p class="music-page-line">登录后可以读取个人歌单、收藏，并使用更高音质。</p>
           <div class="music-login-methods">${methods
             .map((method) => `<button class="music-page-action" data-page="login" data-method="${method.id}">${method.label}</button>`)
             .join("")}</div>
           ${this.loginHint ? `<p class="music-page-hint">${escapeHtml(this.loginHint)}</p>` : ""}`}
    </div>`;
  }
}
