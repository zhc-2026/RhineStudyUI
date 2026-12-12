import { escapeHtml } from "./html";

export interface JournalCategory {
  id: string;
  name: string;
}

export interface JournalEntry {
  id: string;
  categoryId: string;
  fileId?: string;
  title: string;
  summary: string;
  body: string;
  createdAt: number;
  updatedAt: number;
}

const KEY = "rhine-journal-v2";
const LEGACY_KEY = "rhine-journal-v1";
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const stamp = (at: number) => {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export class Journal {
  categories: JournalCategory[] = [];
  entries: JournalEntry[] = [];
  storageOK = true;
  changed = () => {};

  constructor() {
    this.load();
  }

  private load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as {
        categories?: unknown;
        entries?: unknown;
      } | null;
      if (raw) {
        this.categories = Array.isArray(raw.categories)
          ? raw.categories.flatMap((item) => {
              const value = item as Partial<JournalCategory>;
              return typeof value?.name === "string" && value.name.trim()
                ? [{ id: typeof value.id === "string" && value.id ? value.id : uid(), name: value.name.trim().slice(0, 24) }]
                : [];
            })
          : [];
        this.entries = Array.isArray(raw.entries)
          ? raw.entries.flatMap((item) => {
              const value = item as Partial<JournalEntry>;
              if (typeof value?.title !== "string" || !value.title.trim()) return [];
              return [{
                id: typeof value.id === "string" && value.id ? value.id : uid(),
                categoryId: typeof value.categoryId === "string" ? value.categoryId : "",
                fileId: typeof value.fileId === "string" ? value.fileId : undefined,
                title: value.title.trim().slice(0, 120),
                summary: typeof value.summary === "string" ? value.summary.slice(0, 300) : "",
                body: typeof value.body === "string" ? value.body.slice(0, 20000) : "",
                createdAt: typeof value.createdAt === "number" ? value.createdAt : Date.now(),
                updatedAt: typeof value.updatedAt === "number" ? value.updatedAt : Date.now(),
              }];
            })
          : [];
      }
      if (!this.categories.length) {
        this.categories = ["日记", "学习", "生活", "想法"].map((name) => ({ id: uid(), name }));
      } else {
        // 早期版本默认的五个学科分类，改成更通用的日记分类。
        const oldDefaults = ["数学", "英语", "语文", "物理", "化学"];
        if (this.categories.length === oldDefaults.length && oldDefaults.every((name, index) => this.categories[index].name === name)) {
          const general = ["日记", "学习", "生活", "想法", "其他"];
          this.categories = this.categories.map((category, index) => ({ ...category, name: general[index] }));
        }
      }
      if (!this.entries.length) this.migrateLegacy();
      this.ensureCategory();
    } catch {
      this.storageOK = false;
      this.categories = [{ id: uid(), name: "日记" }];
      this.entries = [];
    }
  }

  /** 旧版按档案存储的日志，迁移到第一个类别。 */
  private migrateLegacy() {
    try {
      const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? "null") as Record<string, { at: number; text: string }[]> | null;
      if (!legacy) return;
      const fallback = this.categories[0];
      for (const [fileId, list] of Object.entries(legacy)) {
        if (!Array.isArray(list)) continue;
        for (const item of list) {
          if (!item || typeof item.text !== "string" || !item.text.trim()) continue;
          this.entries.push({
            id: uid(),
            categoryId: fallback.id,
            fileId,
            title: item.text.trim().split("\n")[0].slice(0, 40),
            summary: "",
            body: item.text,
            createdAt: item.at || Date.now(),
            updatedAt: item.at || Date.now(),
          });
        }
      }
    } catch {
      // 旧数据损坏时忽略。
    }
  }

  private ensureCategory() {
    if (!this.categories.length) this.categories.push({ id: uid(), name: "日记" });
    const ids = new Set(this.categories.map((c) => c.id));
    for (const entry of this.entries) {
      if (!ids.has(entry.categoryId)) entry.categoryId = this.categories[0].id;
    }
  }

  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ categories: this.categories, entries: this.entries }));
      this.storageOK = true;
    } catch {
      this.storageOK = false;
    }
    this.changed();
  }

  addCategory(name: string) {
    const value = name.trim().slice(0, 24);
    if (!value) return null;
    if (this.categories.some((c) => c.name === value)) return null;
    const category = { id: uid(), name: value };
    this.categories.push(category);
    this.save();
    return category;
  }

  renameCategory(id: string, name: string) {
    const category = this.categories.find((c) => c.id === id);
    const value = name.trim().slice(0, 24);
    if (!category || !value) return false;
    category.name = value;
    this.save();
    return true;
  }

  removeCategory(id: string) {
    if (this.categories.length <= 1) return false;
    this.categories = this.categories.filter((c) => c.id !== id);
    const fallback = this.categories[0];
    for (const entry of this.entries) if (entry.categoryId === id) entry.categoryId = fallback.id;
    this.save();
    return true;
  }

  categoryEntries(categoryId: string) {
    return this.entries
      .filter((entry) => entry.categoryId === categoryId)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  countByCategory(categoryId: string) {
    return this.entries.filter((entry) => entry.categoryId === categoryId).length;
  }

  addEntry(input: Partial<JournalEntry> & { title: string }) {
    const categoryId = this.categories.some((c) => c.id === input.categoryId)
      ? input.categoryId!
      : this.categories[0].id;
    const now = Date.now();
    const entry: JournalEntry = {
      id: uid(),
      categoryId,
      fileId: input.fileId,
      title: input.title.trim().slice(0, 120),
      summary: (input.summary ?? "").slice(0, 300),
      body: (input.body ?? "").slice(0, 20000),
      createdAt: now,
      updatedAt: now,
    };
    this.entries.push(entry);
    this.save();
    return entry;
  }

  updateEntry(id: string, patch: Partial<JournalEntry>) {
    const entry = this.entries.find((item) => item.id === id);
    if (!entry) return;
    if (typeof patch.title === "string" && patch.title.trim()) entry.title = patch.title.trim().slice(0, 120);
    if (typeof patch.summary === "string") entry.summary = patch.summary.slice(0, 300);
    if (typeof patch.body === "string") entry.body = patch.body.slice(0, 20000);
    if (typeof patch.categoryId === "string" && this.categories.some((c) => c.id === patch.categoryId)) entry.categoryId = patch.categoryId;
    if (typeof patch.fileId === "string") entry.fileId = patch.fileId;
    entry.updatedAt = Date.now();
    this.save();
  }

  removeEntry(id: string) {
    this.entries = this.entries.filter((entry) => entry.id !== id);
    this.save();
  }

  entriesForFile(fileId: string) {
    return this.entries.filter((entry) => entry.fileId === fileId).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  /** 档案详情页里的日志标签。 */
  markupFile(fileId: string, title: string) {
    const entries = this.entriesForFile(fileId);
    return `<div class="panel-label">JOURNAL / 日志</div>
      <div class="journal-file-head"><span>${entries.length} 条记录 · 标题、简介与正文都可以编辑</span><button data-journal-open="${escapeHtml(fileId)}" data-journal-title="${escapeHtml(title)}">写一条日志</button></div>
      ${
        entries.length
          ? `<div class="journal-file-list">${entries
              .map(
                (entry) => `<button class="journal-file-row" data-journal-edit="${entry.id}">
                  <span class="journal-file-title">${escapeHtml(entry.title)}</span>
                  <span class="journal-file-summary">${escapeHtml(entry.summary || entry.body.slice(0, 60) || "没有简介")}</span>
                  <time>${stamp(entry.updatedAt)}</time>
                </button>`,
              )
              .join("")}</div>`
          : `<div class="journal-empty">这份档案还没有日志。写一条，标题、简介和正文都可以随时改。</div>`
      }`;
  }
}

/* ---------- 日志页面 ---------- */

const pad = (n: number) => String(n).padStart(2, "0");
const timeText = (at: number) => {
  const d = new Date(at);
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const paragraph = (body: string) =>
  body
    .split(/\n{2,}|\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("");

type View = "list" | "doc" | "edit";

export class JournalPage {
  private root: HTMLElement;
  private view: HTMLElement;
  private categoryId = "";
  private activeId: string | null = null;
  private mode: View = "list";
  private openState = false;
  private pendingFile: { fileId: string; title: string } | null = null;

  constructor(
    stage: HTMLElement,
    private journal: Journal,
    private hooks: {
      notify: (message: string) => void;
      play: (sound: "ui-tick" | "confirm" | "back" | "page-open") => void;
      onReadInMain: (entry: JournalEntry) => void;
    },
  ) {
    stage.insertAdjacentHTML(
      "beforeend",
      `<section class="study-page journal-page" aria-label="日志" role="dialog" aria-modal="true" hidden>
        <div class="study-top">
          <div class="study-title"><h1>JOURNAL</h1><p>日志与随笔 / 日记 · 学习 · 生活</p></div>
          <button class="study-close" data-journal-action="close" aria-label="关闭日志">CLOSE <span>×</span></button>
        </div>
        <div class="study-body journal-body">
          <nav class="study-rail journal-rail" aria-label="日志分类">
            <div class="journal-rail-head"><span>CATEGORY / 分类</span><span>数量</span></div>
            <div id="journal-categories"></div>
            <form class="journal-cat-add" data-journal-form="category">
              <input name="category" maxlength="24" placeholder="新增类别" aria-label="新增类别" />
              <button type="submit">添加</button>
            </form>
            <div class="study-rail-note" id="journal-rail-note"></div>
          </nav>
          <div class="study-main"><div id="journal-view"></div></div>
        </div>
      </section>`,
    );
    this.root = stage.querySelector(".journal-page")!;
    this.view = this.root.querySelector("#journal-view")!;
    this.root.addEventListener("click", (event) => this.onClick(event));
    this.root.addEventListener("submit", (event) => {
      event.preventDefault();
      this.onSubmit(event.target as HTMLFormElement);
    });
    this.journal.changed = () => {
      if (this.openState) this.refresh();
    };
  }

  get isOpen() {
    return this.openState;
  }

  open(options?: { fileId?: string; title?: string; entryId?: string }) {
    this.openState = true;
    this.root.hidden = false;
    this.root.setAttribute("aria-hidden", "false");
    this.root.parentElement?.scrollTo?.(0, 0);
    if (options?.entryId) {
      const entry = this.journal.entries.find((item) => item.id === options.entryId);
      if (entry) {
        this.categoryId = entry.categoryId;
        this.activeId = entry.id;
        this.mode = "doc";
      }
    } else if (options?.fileId) {
      this.categoryId = this.journal.categories[0].id;
      this.pendingFile = { fileId: options.fileId, title: options.title ?? "" };
      this.activeId = null;
      this.mode = "edit";
    } else {
      this.mode = "list";
      this.activeId = null;
    }
    if (!this.journal.categories.some((c) => c.id === this.categoryId)) this.categoryId = this.journal.categories[0].id;
    this.refresh();
    requestAnimationFrame(() => {
      this.root.dataset.open = "true";
      this.root.querySelector<HTMLElement>(".journal-rail button")?.focus({ preventScroll: true });
    });
    this.hooks.play("page-open");
  }

  close() {
    if (!this.openState) return;
    this.openState = false;
    this.mode = "list";
    this.activeId = null;
    this.pendingFile = null;
    this.root.dataset.open = "false";
    this.root.setAttribute("aria-hidden", "true");
    window.setTimeout(() => {
      if (!this.openState) this.root.hidden = true;
    }, 240);
    this.hooks.play("back");
  }

  private activeEntry() {
    return this.journal.entries.find((entry) => entry.id === this.activeId);
  }

  refresh() {
    if (!this.openState) return;
    const categories = this.journal.categories;
    if (!categories.some((c) => c.id === this.categoryId)) this.categoryId = categories[0].id;
    this.root.querySelector("#journal-categories")!.innerHTML = categories
      .map(
        (category) => `<div class="journal-cat" data-category="${category.id}" data-active="${category.id === this.categoryId}">
          <input class="journal-cat-name" value="${escapeHtml(category.name)}" maxlength="24" aria-label="类别名称" data-journal-rename="${category.id}" />
          <span class="journal-cat-count">${this.journal.countByCategory(category.id)}</span>
          <button class="journal-cat-delete" data-journal-action="remove-category" data-id="${category.id}" title="删除类别">×</button>
        </div>`,
      )
      .join("");
    const category = categories.find((c) => c.id === this.categoryId)!;
    const entries = this.journal.categoryEntries(this.categoryId);
    const entry = this.activeEntry();
    const head = `<div class="plan-head"><h2>${escapeHtml(category.name)}</h2><div class="plan-big">${pad(entries.length)}<small>ENTRIES</small></div></div>
      <div class="plan-toolbar">
        ${this.mode !== "list" ? '<button data-journal-action="back">← 返回列表</button>' : '<span>日记、随笔、学习记录都放在这里</span>'}
        <span class="spacer"></span>
        <span>${this.journal.entries.length} 条 · ${categories.length} 类</span>
        ${this.mode === "list" ? '<button data-journal-action="new">＋ 新建日志</button>' : ""}
      </div>`;
    let body = "";
    if (this.mode === "doc" && entry) body = this.docMarkup(entry);
    else if (this.mode === "edit") body = this.editor(entry);
    else if (entries.length) body = entries.map((item) => this.row(item)).join("");
    else body = `<div class="plan-empty"><b>这个类别还没有日志</b>点右上角“新建日志”，标题、简介和正文都可以随时修改。</div>`;
    this.view.innerHTML = `${head}<div class="plan-scroll">${body}
      <div class="plan-footnote">日志保存在 data/store.json；类别名称可直接在左侧修改，删除类别时其中的日志会移到第一个类别。</div></div>`;
    this.root.querySelector("#journal-rail-note")!.innerHTML = `<strong>JOURNAL</strong>共 ${this.journal.entries.length} 条记录${
      this.journal.storageOK ? "" : "<br>当前无法写入本地存储"
    }`;
    this.root.querySelectorAll<HTMLInputElement>("[data-journal-rename]").forEach((input) => this.bindRename(input));
  }

  private docMarkup(entry: JournalEntry) {
    const category = this.journal.categories.find((c) => c.id === entry.categoryId);
    return `<article class="journal-doc">
      <div class="journal-doc-kicker"><span>JOURNAL / ${escapeHtml(category?.name ?? "未分类")}</span><span>${timeText(entry.updatedAt)}</span></div>
      <h2>${escapeHtml(entry.title)}</h2>
      ${entry.summary ? `<p class="journal-doc-summary">${escapeHtml(entry.summary)}</p>` : ""}
      <div class="detail-rule"></div>
      <div class="journal-doc-meta"><span>${entry.body.length} 字</span><span>创建于 ${timeText(entry.createdAt)}</span></div>
      <div class="journal-doc-body">${paragraph(entry.body) || "<p>还没有正文。</p>"}</div>
      <div class="journal-doc-actions">
        <button data-journal-action="edit" data-id="${entry.id}">编辑</button>
        <button data-journal-action="read-main" data-id="${entry.id}">在主页面查看</button>
        <span class="spacer" style="flex:1"></span>
        <button class="danger-text" data-journal-action="remove" data-id="${entry.id}">删除</button>
      </div>
    </article>`;
  }

  private row(entry: JournalEntry) {
    return `<div class="journal-row" data-entry="${entry.id}">
      <div class="journal-row-main">
        <button class="journal-row-open" data-journal-action="open" data-id="${entry.id}">
          <span class="journal-row-title">${escapeHtml(entry.title)}</span>
          <span class="journal-row-summary">${escapeHtml(entry.summary || "没有简介")}</span>
        </button>
        <div class="journal-row-meta"><span>${timeText(entry.updatedAt)}</span><span>${entry.body.length} 字</span></div>
      </div>
      <div class="plan-row-actions"><button data-journal-action="edit" data-id="${entry.id}">编辑</button><button class="danger" data-journal-action="remove" data-id="${entry.id}">删除</button></div>
    </div>`;
  }

  private editor(entry?: JournalEntry) {
    const current = entry;
    return `<form class="journal-editor" data-journal-form="entry" data-id="${current?.id ?? ""}">
      <div class="journal-editor-head"><span>${current ? "EDIT ENTRY" : "NEW ENTRY"}</span><span>${current ? timeText(current.updatedAt) : "时间自动记录"}</span></div>
      <input name="title" maxlength="120" placeholder="标题 / 今天发生了什么" value="${escapeHtml(current?.title ?? "")}" required />
      <input name="summary" maxlength="300" placeholder="一句话简介（可选）" value="${escapeHtml(current?.summary ?? "")}" />
      <textarea name="body" rows="10" placeholder="正文…">${escapeHtml(current?.body ?? "")}</textarea>
      <div class="journal-editor-bar">
        <select name="categoryId" aria-label="所属类别">${this.journal.categories
          .map((c) => `<option value="${c.id}"${c.id === (current?.categoryId ?? this.categoryId) ? " selected" : ""}>${escapeHtml(c.name)}</option>`)
          .join("")}</select>
        <span class="spacer" style="flex:1"></span>
        <button type="button" data-journal-action="cancel">取消</button>
        <button type="submit" class="plan-submit">保存</button>
      </div>
    </form>`;
  }

  private onClick(event: Event) {
    const target = event.target as Element;
    const categoryRow = target.closest<HTMLElement>(".journal-cat");
    if (categoryRow && !target.closest("button") && !target.closest("input")) {
      this.categoryId = categoryRow.dataset.category!;
      this.mode = "list";
      this.activeId = null;
      this.hooks.play("ui-tick");
      this.refresh();
      return;
    }
    const actionEl = target.closest<HTMLElement>("[data-journal-action]");
    if (actionEl) {
      const action = actionEl.dataset.journalAction!;
      const id = actionEl.dataset.id ?? "";
      if (action === "close") this.close();
      if (action === "new") {
        this.mode = "edit";
        this.activeId = null;
        this.refresh();
        requestAnimationFrame(() => this.view.querySelector<HTMLInputElement>('input[name="title"]')?.focus({ preventScroll: true }));
      }
      if (action === "open") {
        this.activeId = id;
        this.mode = "doc";
        this.refresh();
        this.view.parentElement?.scrollTo?.(0, 0);
      }
      if (action === "edit") {
        const entry = this.journal.entries.find((item) => item.id === id);
        if (entry) {
          this.categoryId = entry.categoryId;
          this.activeId = id;
          this.mode = "edit";
          this.refresh();
          requestAnimationFrame(() => this.view.querySelector<HTMLInputElement>('input[name="title"]')?.focus({ preventScroll: true }));
        }
      }
      if (action === "back") {
        this.mode = "list";
        this.activeId = null;
        this.pendingFile = null;
        this.refresh();
      }
      if (action === "cancel") {
        this.mode = this.activeId ? "doc" : "list";
        this.pendingFile = null;
        this.refresh();
      }
      if (action === "read-main") {
        const entry = this.journal.entries.find((item) => item.id === id);
        if (entry) this.hooks.onReadInMain(entry);
      }
      if (action === "remove") {
        if (id) this.journal.removeEntry(id);
        this.activeId = null;
        this.mode = "list";
        this.hooks.notify("日志已删除");
      }
      if (action === "remove-category") {
        if (this.journal.removeCategory(id)) this.hooks.notify("类别已删除，日志已移到第一个类别");
        else this.hooks.notify("至少保留一个类别");
      }
      return;
    }
    const open = target.closest<HTMLElement>("[data-journal-open]");
    if (open) {
      this.open({ fileId: open.dataset.journalOpen!, title: open.dataset.journalTitle ?? "" });
      return;
    }
    const editEntry = target.closest<HTMLElement>("[data-journal-edit]");
    if (editEntry) {
      this.open({ entryId: editEntry.dataset.journalEdit! });
    }
  }

  private onSubmit(form: HTMLFormElement) {
    const data = new FormData(form);
    if (form.dataset.journalForm === "category") {
      const name = String(data.get("category") ?? "");
      const created = this.journal.addCategory(name);
      if (created) {
        this.categoryId = created.id;
        this.mode = "list";
        this.refresh();
      } else this.hooks.notify("类别为空或已存在");
      return;
    }
    const id = form.dataset.id ?? "";
    const title = String(data.get("title") ?? "").trim();
    if (!title) {
      this.hooks.notify("请填写标题");
      return;
    }
    const payload = {
      title,
      summary: String(data.get("summary") ?? ""),
      body: String(data.get("body") ?? ""),
      categoryId: String(data.get("categoryId") ?? this.categoryId),
      fileId: this.pendingFile?.fileId,
    };
    const saved = id ? (this.journal.updateEntry(id, payload), this.journal.entries.find((e) => e.id === id)) : this.journal.addEntry(payload);
    this.activeId = saved?.id ?? null;
    this.mode = saved ? "doc" : "list";
    this.pendingFile = null;
    this.hooks.play("confirm");
    this.refresh();
  }

  /** 左侧类别名直接编辑。 */
  private bindRename(input: HTMLInputElement) {
    const id = input.dataset.journalRename;
    if (!id) return;
    const commit = () => {
      if (!this.journal.renameCategory(id, input.value)) input.value = this.journal.categories.find((c) => c.id === id)?.name ?? input.value;
      this.refresh();
    };
    input.addEventListener("change", commit);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        commit();
        input.blur();
      }
    });
  }
}

/* ---------- 主页面阅读视图 ---------- */

export class JournalReader {
  private root: HTMLElement;
  private content: HTMLElement;
  private openState = false;

  constructor(private stage: HTMLElement) {
    stage.insertAdjacentHTML(
      "beforeend",
      `<section class="journal-reader" aria-label="日志阅读" hidden>
        <button class="back-button" data-journal-reader="close">← <span>JOURNAL</span><small>ESC</small></button>
        <article class="detail-content journal-reader-content"></article>
      </section>`,
    );
    this.root = stage.querySelector(".journal-reader")!;
    this.content = this.root.querySelector(".journal-reader-content")!;
    this.root.addEventListener("click", (event) => {
      if ((event.target as Element).closest("[data-journal-reader='close']")) this.close();
    });
  }

  get isOpen() {
    return this.openState;
  }

  open(entry: JournalEntry, categoryName: string) {
    this.openState = true;
    this.root.hidden = false;
    this.root.setAttribute("aria-hidden", "false");
    this.content.innerHTML = `<div class="journal-doc-kicker"><span>JOURNAL / ${escapeHtml(categoryName)}</span><span>${timeText(entry.updatedAt)}</span></div>
      <h2>${escapeHtml(entry.title)}</h2>
      ${entry.summary ? `<p class="journal-doc-summary">${escapeHtml(entry.summary)}</p>` : ""}
      <div class="detail-rule"></div>
      <div class="journal-doc-meta"><span>${entry.body.length} 字</span><span>创建于 ${timeText(entry.createdAt)}</span></div>
      <div class="journal-doc-body">${paragraph(entry.body) || "<p>还没有正文。</p>"}</div>`;
    requestAnimationFrame(() => {
      this.root.dataset.open = "true";
      this.root.querySelector<HTMLElement>("[data-journal-reader='close']")?.focus({ preventScroll: true });
    });
  }

  close() {
    if (!this.openState) return;
    this.openState = false;
    this.root.dataset.open = "false";
    this.root.setAttribute("aria-hidden", "true");
    window.setTimeout(() => {
      if (!this.openState) this.root.hidden = true;
    }, 180);
  }
}
