import { escapeHtml } from "./html";
import type { Journal } from "./journal";
import builtinSource from "../plugins/study-countdown.js?raw";

type FolderModule = { default?: { id?: string; name?: string; version?: string; setup?: (api: PluginApi) => void } };
// plugins/ 目录里的 .js 会在启动时自动加载，不需要在设置里导入。
const folderModules = import.meta.glob("../plugins/*.js") as Record<string, () => Promise<FolderModule>>;

const KEY = "rhine-plugins-v1";

type PanelRender = (root: HTMLElement) => void;

interface StoredPlugin {
  id: string;
  name: string;
  version: string;
  code: string;
  enabled: boolean;
}

interface PanelSpec {
  id: string;
  label: string;
  glyph?: string;
  subtitle?: string;
  render: PanelRender;
}

interface SettingsSpec {
  id: string;
  title: string;
  render: PanelRender;
}

interface FloatingSpec {
  id: string;
  panelId?: string;
  render: PanelRender;
  onClick?: () => void;
}

export interface PluginApi {
  id: string;
  version: string;
  ui: {
    addPanel: (spec: PanelSpec) => { open: () => void; close: () => void };
    addSettingsSection: (spec: SettingsSpec) => void;
    addFloatingWidget: (spec: FloatingSpec) => { refresh: () => void; remove: () => void };
    refreshWidgets: () => void;
    toast: (message: string) => void;
  };
  events: { on: (name: string, callback: (payload?: unknown) => void) => () => void };
  data: { get: (key: string) => unknown; set: (key: string, value: unknown) => void };
  journal: {
    categories: () => { id: string; name: string }[];
    addCategory: (name: string) => unknown;
    addEntry: (entry: { title: string; summary?: string; body?: string; categoryId?: string }) => unknown;
  };
  navigate: (panelId: string) => void;
}

interface ActivePlugin {
  dispose: Set<() => void>;
  panels: Set<HTMLElement>;
  navButtons: Set<HTMLButtonElement>;
  panelsById: Map<string, { element: HTMLElement; open: () => void; close: () => void }>;
}

const sample = `// RhineStudy 插件示例
// 保存为 .js 后，在 设置 → 插件 中导入。
export default {
  id: "study-notes-helper",
  name: "学习提示插件",
  version: "1.0.0",
  setup(api) {
    api.ui.addPanel({
      id: "tips",
      label: "PLUGIN",
      glyph: "◇",
      subtitle: "插件页面",
      render(root) {
        const count = api.data.get("opens") || 0;
        api.data.set("opens", count + 1);
        root.innerHTML = \`
          <div class="plan-head"><h2>插件页面</h2><div class="plan-big">\${String(count + 1).padStart(2, "0")}<small>OPENS</small></div></div>
          <div class="plan-scroll">
            <div class="plan-section-label"><span>MESSAGE / 来自插件</span></div>
            <div class="plan-empty"><b>插件已生效</b>这个面板由本地插件生成，可以读取日志分类、写入数据，也可以监听每秒事件。</div>
          </div>\`;
      }
    });

    api.ui.addSettingsSection({
      id: "tips-settings",
      title: "插件设置",
      render(root) {
        root.innerHTML = '<p class="plan-footnote">这里可以放插件自己的设置项。插件数据保存在浏览器中。</p>';
      }
    });

    api.events.on("second", () => {});
  }
};
`;

interface FolderPlugin {
  id: string;
  name: string;
  version: string;
  enabled: boolean;
  path: string;
  module: () => Promise<FolderModule>;
}

export class PluginHost {
  private records: StoredPlugin[] = [];
  private folders: FolderPlugin[] = [];
  private active = new Map<string, ActivePlugin>();
  private listeners = new Map<string, Set<(payload?: unknown) => void>>();
  private settingsSections = new Map<string, SettingsSpec[]>();
  private widgetRenderers = new Set<() => void>();

  constructor(
    private stage: HTMLElement,
    private hooks: {
      notify: (message: string) => void;
      play: (sound: "ui-tick" | "confirm") => void;
      journal: Journal;
    },
  ) {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]") as StoredPlugin[];
      this.records = Array.isArray(saved) ? saved.filter((item) => item && typeof item.code === "string") : [];
    } catch {
      this.records = [];
    }
  }

  list() {
    return this.records.map(({ id, name, version, enabled }) => ({ id, name, version, enabled }));
  }

  async init() {
    // 项目文件夹里的插件优先：同 id 时不再加载设置里导入的副本。
    await this.loadFolderPlugins();
    const folderIds = new Set(this.folders.map((item) => item.id));
    for (const record of this.records.filter((item) => item.enabled && !folderIds.has(item.id))) {
      await this.activate(record);
    }
    await this.ensureBuiltin();
    window.setInterval(() => this.refreshWidgets(), 60000);
  }

  private folderState(): Record<string, boolean> {
    try {
      return JSON.parse(localStorage.getItem("rhine-folder-plugins") ?? "{}") as Record<string, boolean>;
    } catch {
      return {};
    }
  }

  private saveFolderState(state: Record<string, boolean>) {
    try {
      localStorage.setItem("rhine-folder-plugins", JSON.stringify(state));
    } catch {
      // 存储失败时只在本次会话生效。
    }
  }

  /** 扫描 plugins/ 目录，自动注册其中的 .js 文件。 */
  private async loadFolderPlugins() {
    const state = this.folderState();
    for (const [path, loader] of Object.entries(folderModules)) {
      try {
        const module = await loader();
        const manifest = (module.default ?? module) as { id?: string; name?: string; version?: string };
        const id = String(manifest?.id ?? path.split("/").pop()?.replace(/\.js$/, ""));
        const entry: FolderPlugin = {
          id,
          name: String(manifest?.name ?? id),
          version: String(manifest?.version ?? "1.0.0"),
          enabled: state[id] !== false,
          path,
          module: loader,
        };
        this.folders.push(entry);
        if (entry.enabled && !this.active.has(id)) await this.activateModule(entry, loader);
      } catch (error) {
        console.warn("folder plugin failed", path, error);
      }
    }
  }

  private async activateModule(record: { id: string; name: string; version: string }, loader: () => Promise<FolderModule>) {
    if (this.active.has(record.id)) return false;
    const state: ActivePlugin = {
      dispose: new Set(),
      panels: new Set(),
      navButtons: new Set(),
      panelsById: new Map(),
    };
    this.active.set(record.id, state);
    try {
      const module = await loader();
      const instance = module.default ?? module;
      const setup = (instance as { setup?: (api: PluginApi) => void })?.setup;
      if (typeof setup !== "function") throw new Error("插件缺少 setup(api)");
      setup(this.api({ ...record, code: "", enabled: true }, state));
      return true;
    } catch (error) {
      console.warn("plugin failed", record.id, error);
      this.deactivate(record.id);
      this.hooks.notify(`插件 ${record.name} 加载失败：${(error as Error).message}`);
      return false;
    }
  }

  async toggleFolder(id: string) {
    const folder = this.folders.find((item) => item.id === id);
    if (!folder) return;
    folder.enabled = !folder.enabled;
    const state = this.folderState();
    state[id] = folder.enabled;
    this.saveFolderState(state);
    if (folder.enabled) await this.activateModule(folder, folder.module);
    else this.deactivate(id);
  }

  private refreshWidgets() {
    for (const refresh of this.widgetRenderers) {
      try {
        refresh();
      } catch {
        // 单个插件的小组件失败不影响其他插件。
      }
    }
  }

  /** 首次运行（或插件升级）时安装一个可见的内置插件，让插件效果立刻可见。 */
  private async ensureBuiltin() {
    try {
      const installed =
        this.records.some((item) => item.id === "study-countdown" && item.version === "1.1.0") ||
        this.folders.some((item) => item.id === "study-countdown" && item.version === "1.1.0");
      if (installed) {
        localStorage.setItem("rhine-builtin-countdown-v2", "1");
        return;
      }
      const file = new File([builtinSource], "study-countdown.js", { type: "text/javascript" });
      const ok = await this.installFromFile(file);
      if (ok) localStorage.setItem("rhine-builtin-countdown-v2", "1");
      else console.warn("RhineStudy: 内置倒计时插件安装失败");
    } catch (error) {
      console.warn("RhineStudy: 内置倒计时插件安装异常", error);
    }
  }

  private save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.records));
    } catch {
      this.hooks.notify("插件无法保存，可能是浏览器存储空间不足");
    }
  }

  private api(record: StoredPlugin, state: ActivePlugin): PluginApi {
    const host = this;
    return {
      id: record.id,
      version: record.version,
      ui: {
        addPanel(spec) {
          const { element, button, open, close } = host.createPanel(spec, state);
          state.panels.add(element);
          state.navButtons.add(button);
          state.panelsById.set(spec.id, { element, open, close });
          return { open, close };
        },
        addSettingsSection(spec) {
          const list = host.settingsSections.get(record.id) ?? [];
          list.push(spec);
          host.settingsSections.set(record.id, list);
        },
        addFloatingWidget(spec) {
          const element = document.createElement("button");
          element.className = "plugin-widget";
          element.type = "button";
          element.dataset.widgetId = spec.id;
          element.innerHTML = '<span class="plugin-widget-body"></span><span class="plugin-widget-hint">↗</span>';
          const body = element.querySelector(".plugin-widget-body") as HTMLElement;
          const refresh = () => {
            try {
              spec.render(body);
            } catch (error) {
              console.warn("plugin widget failed", spec.id, error);
            }
          };
          element.addEventListener("click", () => {
            if (spec.onClick) spec.onClick();
            else if (spec.panelId) state.panelsById.get(spec.panelId)?.open();
            host.hooks.play("ui-tick");
          });
          host.stage.appendChild(element);
          refresh();
          host.widgetRenderers.add(refresh);
          const dispose = () => {
            host.widgetRenderers.delete(refresh);
            element.remove();
          };
          state.dispose.add(dispose);
          return { refresh, remove: dispose };
        },
        refreshWidgets: () => host.refreshWidgets(),
        toast: (message) => host.hooks.notify(String(message).slice(0, 160)),
      },
      events: {
        on(name, callback) {
          const set = host.listeners.get(name) ?? new Set();
          set.add(callback);
          host.listeners.set(name, set);
          const off = () => set.delete(callback);
          state.dispose.add(off);
          return off;
        },
      },
      data: {
        get: (key) => {
          try {
            return JSON.parse(localStorage.getItem(`rhine-plugin-${record.id}-${key}`) ?? "null");
          } catch {
            return null;
          }
        },
        set: (key, value) => {
          try {
            localStorage.setItem(`rhine-plugin-${record.id}-${key}`, JSON.stringify(value));
          } catch {
            host.hooks.notify("插件数据写入失败");
          }
        },
      },
      journal: {
        categories: () => host.hooks.journal.categories.map(({ id, name }) => ({ id, name })),
        addCategory: (name) => host.hooks.journal.addCategory(name),
        addEntry: (entry) => host.hooks.journal.addEntry({ ...entry, title: entry.title }),
      },
      navigate: (panelId) => state.panelsById.get(panelId)?.open(),
    };
  }

  private createPanel(spec: PanelSpec, state: ActivePlugin) {
    const element = document.createElement("section");
    element.className = "study-page plugin-page";
    element.setAttribute("role", "dialog");
    element.setAttribute("aria-modal", "true");
    element.hidden = true;
    element.innerHTML = `<div class="study-top"><div class="study-title"><h1>${escapeHtml(spec.label)}</h1><p>${escapeHtml(spec.subtitle ?? "插件页面")}</p></div><button class="study-close" data-plugin-close>CLOSE <span>×</span></button></div><div class="study-body plugin-body"><div class="study-main"><div class="plugin-content"></div></div></div>`;
    this.stage.appendChild(element);
    const open = () => {
      element.hidden = false;
      requestAnimationFrame(() => (element.dataset.open = "true"));
      try {
        spec.render(element.querySelector(".plugin-content") as HTMLElement);
      } catch (error) {
        this.hooks.notify(`插件页面出错：${(error as Error).message}`);
      }
    };
    const close = () => {
      element.dataset.open = "false";
      window.setTimeout(() => {
        if (element.dataset.open !== "true") element.hidden = true;
      }, 240);
    };
    element.addEventListener("click", (event) => {
      if ((event.target as Element).closest("[data-plugin-close]")) close();
    });
    const button = document.createElement("button");
    button.dataset.action = `plugin-${spec.id}`;
    button.innerHTML = `<span class="nav-mark nav-mark-text">${escapeHtml(spec.glyph ?? "◇")}</span> ${escapeHtml(spec.label)}`;
    button.addEventListener("click", () => {
      open();
      this.hooks.play("ui-tick");
    });
    const nav = document.querySelector(".system-nav");
    const settings = nav?.querySelector(".settings-button");
    nav?.insertBefore(button, settings ?? null);
    state.dispose.add(() => {
      element.remove();
      button.remove();
    });
    return { element, button, open, close };
  }

  private async activate(record: StoredPlugin) {
    if (this.active.has(record.id)) return true;
    const state: ActivePlugin = {
      dispose: new Set(),
      panels: new Set(),
      navButtons: new Set(),
      panelsById: new Map(),
    };
    this.active.set(record.id, state);
    try {
      const url = URL.createObjectURL(new Blob([record.code], { type: "text/javascript" }));
      let module: { default?: { setup?: (api: PluginApi) => void }; setup?: (api: PluginApi) => void };
      try {
        module = await import(/* @vite-ignore */ url);
      } finally {
        URL.revokeObjectURL(url);
      }
      const plugin = module.default ?? module;
      const setup = (plugin as { setup?: (api: PluginApi) => void })?.setup;
      if (typeof setup !== "function") throw new Error("插件缺少 setup(api)");
      setup(this.api(record, state));
      return true;
    } catch (error) {
      console.warn("plugin failed", record.id, error);
      this.deactivate(record.id);
      this.hooks.notify(`插件 ${record.name} 加载失败：${(error as Error).message}`);
      return false;
    }
  }

  private deactivate(id: string) {
    const state = this.active.get(id);
    if (!state) return;
    for (const dispose of state.dispose) {
      try {
        dispose();
      } catch {
        // 忽略单个清理错误。
      }
    }
    this.active.delete(id);
    this.settingsSections.delete(id);
  }

  async installFromFile(file: File) {
    try {
      const code = await file.text();
      const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
      let module: { default?: { id?: string; name?: string; version?: string }; id?: string; name?: string; version?: string };
      try {
        module = await import(/* @vite-ignore */ url);
      } finally {
        URL.revokeObjectURL(url);
      }
      const manifest = module.default ?? module;
      const id = String(manifest?.id ?? file.name.replace(/\.js$/i, ""));
      const name = String(manifest?.name ?? id);
      const version = String(manifest?.version ?? "1.0.0");
      const existing = this.records.find((item) => item.id === id);
      if (existing) {
        existing.code = code;
        existing.name = name;
        existing.version = version;
        existing.enabled = true;
      } else {
        this.records.push({ id, name, version, code, enabled: true });
      }
      this.save();
      if (this.active.has(id)) this.deactivate(id);
      await this.activate(this.records.find((item) => item.id === id)!);
      this.hooks.notify(`插件 ${name} 已启用`);
      return true;
    } catch (error) {
      this.hooks.notify(`插件导入失败：${(error as Error).message}`);
      return false;
    }
  }

  async toggle(id: string) {
    const record = this.records.find((item) => item.id === id);
    if (!record) return;
    record.enabled = !record.enabled;
    this.save();
    if (record.enabled) await this.activate(record);
    else this.deactivate(id);
  }

  remove(id: string) {
    this.deactivate(id);
    this.records = this.records.filter((item) => item.id !== id);
    this.save();
  }

  downloadSample() {
    const url = URL.createObjectURL(new Blob([sample], { type: "text/javascript" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "rhine-plugin-sample.js";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.hooks.notify("已下载插件示例");
  }

  async installSample() {
    const file = new File([sample], "rhine-plugin-sample.js", { type: "text/javascript" });
    return this.installFromFile(file);
  }

  private listMarkup() {
    const folderIds = new Set(this.folders.map((item) => item.id));
    const stored = this.records
      .filter((record) => !folderIds.has(record.id))
      .map(
        (record) => `<div class="plugin-row" data-plugin-id="${escapeHtml(record.id)}">
          <div><b>${escapeHtml(record.name)}</b><small>${escapeHtml(record.id)} · v${escapeHtml(record.version)}</small></div>
          <div class="plugin-row-actions">
            <button data-plugin-toggle="${escapeHtml(record.id)}" aria-pressed="${record.enabled}">${record.enabled ? "已启用" : "已停用"}</button>
            <button data-plugin-remove="${escapeHtml(record.id)}" class="danger">移除</button>
          </div>
        </div>`,
      )
      .join("");
    const folder = this.folders
      .map(
        (item) => `<div class="plugin-row" data-folder-id="${escapeHtml(item.id)}">
          <div><b>${escapeHtml(item.name)}</b><small>${escapeHtml(item.path)} · v${escapeHtml(item.version)} · 项目文件夹</small></div>
          <div class="plugin-row-actions">
            <button data-folder-toggle="${escapeHtml(item.id)}" aria-pressed="${item.enabled}">${item.enabled ? "已启用" : "已停用"}</button>
          </div>
        </div>`,
      )
      .join("");
    return stored + folder || '<div class="plugin-empty">还没有插件</div>';
  }

  managerMarkup() {
    return `<div class="plugin-manager"><strong>PLUGINS / 插件</strong><p>可以直接把 .js 插件放进项目的 <code>plugins/</code> 文件夹，刷新页面就会自动加载；也可以在这里导入单个文件。插件拥有页面权限，请只使用自己信任的文件。</p>
      <div class="plugin-list">${this.listMarkup()}</div>
      <div class="plugin-actions"><button data-plugin-import>导入插件 .js</button><button data-plugin-sample>下载示例</button><button data-plugin-install-sample>安装内置示例</button></div>
      <input type="file" accept=".js,.mjs" data-plugin-file hidden />
    </div>`;
  }

  decorateSettings(root: HTMLElement) {
    const manager = root.querySelector<HTMLElement>(".plugin-manager");
    if (manager && !manager.dataset.bound) {
      manager.dataset.bound = "true";
      const file = manager.querySelector<HTMLInputElement>("[data-plugin-file]");
      manager.addEventListener("click", (event) => {
        const target = event.target as Element;
        if (target.closest("[data-plugin-import]")) file?.click();
        const toggle = target.closest<HTMLElement>("[data-plugin-toggle]");
        if (toggle?.dataset.pluginToggle) {
          void this.toggle(toggle.dataset.pluginToggle).then(() => this.refreshManager(manager));
        }
        const remove = target.closest<HTMLElement>("[data-plugin-remove]");
        if (remove?.dataset.pluginRemove) {
          this.remove(remove.dataset.pluginRemove);
          this.refreshManager(manager);
        }
        const folderToggle = target.closest<HTMLElement>("[data-folder-toggle]");
        if (folderToggle?.dataset.folderToggle) {
          void this.toggleFolder(folderToggle.dataset.folderToggle).then(() => this.refreshManager(manager));
        }
        if (target.closest("[data-plugin-sample]")) this.downloadSample();
        if (target.closest("[data-plugin-install-sample]")) {
          void this.installSample().then(() => this.refreshManager(manager));
        }
      });
      file?.addEventListener("change", () => {
        const selected = file.files?.[0];
        if (selected) void this.installFromFile(selected).then(() => {
          this.refreshManager(manager);
          (document.querySelector(".plugin-manager") as HTMLElement | null)?.scrollIntoView({ block: "nearest" });
        });
        file.value = "";
      });
    }
    // 插件自定义设置区
    const host = root.querySelector<HTMLElement>(".plugin-sections");
    if (host && !host.dataset.bound) {
      host.dataset.bound = "true";
      host.innerHTML = "";
      for (const record of this.records.filter((item) => item.enabled)) {
        for (const section of this.settingsSections.get(record.id) ?? []) {
          const block = document.createElement("div");
          block.className = "plugin-section";
          block.innerHTML = `<strong>${escapeHtml(section.title)}</strong><div class="plugin-section-body"></div>`;
          host.appendChild(block);
          try {
            section.render(block.querySelector(".plugin-section-body") as HTMLElement);
          } catch (error) {
            console.warn("plugin settings failed", section.id, error);
          }
        }
      }
    }
  }

  private refreshManager(manager: HTMLElement) {
    const container = manager.querySelector(".plugin-list");
    if (container) container.innerHTML = this.listMarkup();
  }

  emit(name: string, payload?: unknown) {
    const set = this.listeners.get(name);
    if (!set) return;
    for (const callback of set) {
      try {
        callback(payload);
      } catch (error) {
        console.warn("plugin event failed", name, error);
      }
    }
  }
}
