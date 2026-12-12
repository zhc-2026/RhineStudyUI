/**
 * 本地开发服务器会把 localStorage 里的 rhine-* 数据同步到项目 data/store.json，
 * 刷新、重启浏览器或换浏览器后仍然能从文件恢复；静态部署时自动退回 localStorage。
 */

const API = "/api/store";
const KEYS = "rhine-";
const originalSet = Storage.prototype.setItem;
const originalRemove = Storage.prototype.removeItem;
let available = false;
const pending = new Map<string, string | null>();
let flushTimer: ReturnType<typeof setTimeout> | undefined;
let installed = false;

const withTimeout = async (input: RequestInfo, init: RequestInit, ms: number) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

const flush = (beacon = false) => {
  if (!pending.size) return;
  const entries: Record<string, string | null> = {};
  for (const [key, value] of pending) entries[key] = value;
  pending.clear();
  const body = JSON.stringify({ entries });
  if (beacon && navigator.sendBeacon) {
    navigator.sendBeacon(API, new Blob([body], { type: "application/json" }));
    return;
  }
  void fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body }).catch(() => {});
};

const queue = (key: string, value: string | null) => {
  pending.set(key, value);
  clearTimeout(flushTimer);
  flushTimer = setTimeout(() => flush(), 320);
};

const installMirror = () => {
  if (installed) return;
  installed = true;
  Storage.prototype.setItem = function (key: string, value: string) {
    originalSet.call(this, key, value);
    if (this === localStorage && key.startsWith(KEYS)) queue(key, String(value));
  };
  Storage.prototype.removeItem = function (key: string) {
    originalRemove.call(this, key);
    if (this === localStorage && key.startsWith(KEYS)) queue(key, null);
  };
  window.addEventListener("pagehide", () => flush(true));
};

export async function initPersistence(): Promise<boolean> {
  if (available) return true;
  if (typeof window === "undefined" || location.protocol === "file:") return false;
  try {
    const response = await withTimeout(API, { cache: "no-store" }, 1800);
    if (!response.ok) return false;
    const stored = (await response.json()) as Record<string, string>;
    if (!stored || typeof stored !== "object") return false;
    available = true;
    const serverKeys = Object.keys(stored).filter((key) => key.startsWith(KEYS) && typeof stored[key] === "string");
    if (serverKeys.length) {
      for (const key of serverKeys) originalSet.call(localStorage, key, stored[key]);
    }
    // 文件里没有、浏览器里已有的键（例如首次启用文件存储前的插件与计时数据）也要补传。
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (key && key.startsWith(KEYS) && !(key in stored)) queue(key, localStorage.getItem(key));
    }
    flush();
    installMirror();
    return true;
  } catch {
    return false;
  }
}

export const persistenceAvailable = () => available;

/** 需要立即落盘时手动调用（例如保存日志后）。 */
export function flushPersistence() {
  flush();
}

/** 供音乐模块使用：文件是否由本地服务器托管。 */
export const persistenceEndpoints = {
  music: "/api/music",
};
