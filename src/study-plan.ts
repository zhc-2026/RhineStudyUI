import {
  StudyStore,
  customStatus,
  dateText,
  dayKey,
  goalStatus,
  importanceText,
  isoWeek,
  mondayOf,
  shiftDay,
  statusText,
  taskMinutes,
  taskStatus,
  urgencyText,
  weekdayText,
  weekRange,
  type GoalStatus,
  type Level,
  type StudyTask,
  type TaskStatus,
  type WeeklyGoal,
} from "./study-store";
import { escapeHtml } from "./html";

export type PlanSection = "weekly" | "daily" | "custom";

const pad = (n: number) => String(n).padStart(2, "0");
const timeText = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const durationText = (minutes: number) => {
  if (minutes < 60) return `${minutes} 分钟`;
  const hour = Math.floor(minutes / 60), rest = minutes % 60;
  return rest ? `${hour} 小时 ${rest} 分` : `${hour} 小时`;
};
const levelOptions = (labels: string[], value: number) =>
  labels.map((label, i) => `<option value="${i}"${i === value ? " selected" : ""}>${label}</option>`).join("");

const levelMarkup = (task: StudyTask) => {
  const marks: string[] = [];
  if (task.urgency) marks.push(`<span class="level-mark">紧急 · ${urgencyText(task.urgency)}</span>`);
  if (task.importance) marks.push(`<span class="level-mark importance">重要 · ${importanceText(task.importance)}</span>`);
  return marks.join("");
};

const stateLine = (status: TaskStatus | GoalStatus, extra = "") => {
  const text = statusText[status] ?? "";
  return `<span class="state-line" data-status="${status}"><i></i>${text}${extra}</span>`;
};

export class StudyPlanPage {
  private root: HTMLElement;
  private view: HTMLElement;
  private fileInput: HTMLInputElement;
  private section: PlanSection = "daily";
  private day = dayKey(new Date());
  private week = mondayOf(this.day);
  private importMode: "replace" | "merge" = "replace";
  private editing: { kind: "task" | "goal" | "custom"; id: string } | null = null;
  private openState = false;

  constructor(
    private stage: HTMLElement,
    private store: StudyStore,
    private hooks: {
      notify: (message: string) => void;
      play: (sound: "ui-tick" | "confirm" | "back") => void;
      onChange: () => void;
    },
  ) {
    stage.insertAdjacentHTML(
      "beforeend",
      `<section class="study-page" aria-label="学习计划" aria-modal="true" role="dialog" hidden>
        <div class="study-top">
          <div class="study-title"><h1>LEARNING PLAN</h1><p>学习计划 / 周与日的时间编排</p></div>
          <button class="study-close" data-plan="close" aria-label="关闭学习计划">CLOSE <span>×</span></button>
        </div>
        <div class="study-body">
          <nav class="study-rail" aria-label="计划分类">
            <button data-plan-section="weekly" role="tab"><small>01</small>周计划</button>
            <button data-plan-section="daily" role="tab"><small>02</small>日计划</button>
            <button data-plan-section="custom" role="tab"><small>03</small>自定义时长</button>
            <div class="study-rail-note" id="plan-rail-note"></div>
          </nav>
          <div class="study-main"><div id="plan-view"></div></div>
        </div>
        <input type="file" id="plan-import-file" accept=".js,.mjs,.json,.txt,text/javascript,application/json" />
      </section>`,
    );
    this.root = stage.querySelector(".study-page")!;
    this.view = this.root.querySelector("#plan-view")!;
    this.fileInput = this.root.querySelector("#plan-import-file")!;
    this.root.addEventListener("click", (event) => this.onClick(event));
    this.root.addEventListener("submit", (event) => {
      event.preventDefault();
      this.submit(event.target as HTMLFormElement);
    });
    this.fileInput.addEventListener("change", () => void this.importFile());
  }

  get isOpen() {
    return this.openState;
  }

  open(section?: PlanSection) {
    this.section = section ?? "daily";
    this.day = dayKey(new Date());
    this.week = mondayOf(this.day);
    this.editing = null;
    this.openState = true;
    this.root.hidden = false;
    this.root.setAttribute("aria-hidden", "false");
    this.stage.scrollLeft = 0;
    this.stage.scrollTop = 0;
    this.refresh();
    requestAnimationFrame(() => {
      this.root.dataset.open = "true";
      this.root.querySelector<HTMLElement>(`[data-plan-section="${this.section}"]`)?.focus({ preventScroll: true });
    });
  }

  close() {
    if (!this.openState) return;
    this.openState = false;
    this.root.dataset.open = "false";
    this.root.setAttribute("aria-hidden", "true");
    window.setTimeout(() => {
      if (!this.openState) this.root.hidden = true;
    }, 240);
    this.editing = null;
  }

  refresh() {
    if (!this.openState) return;
    this.root.querySelectorAll<HTMLElement>("[data-plan-section]").forEach((button) => {
      button.setAttribute("aria-selected", String(button.dataset.planSection === this.section));
      button.setAttribute("tabindex", button.dataset.planSection === this.section ? "0" : "-1");
    });
    this.view.innerHTML =
      this.section === "weekly" ? this.weeklyMarkup() : this.section === "daily" ? this.dailyMarkup() : this.customMarkup();
    this.renderRailNote();
  }

  /** 每秒只更新行状态，避免重绘打断正在填写的表单。 */
  private lastTick = 0;
  tick(now = Date.now()) {
    if (!this.openState || now - this.lastTick < 1000) return;
    this.lastTick = now;
    this.paintRows(now);
  }

  /** 外部数据变化时同步；正在输入表单时只更新状态文字。 */
  sync() {
    if (!this.openState) return;
    const active = document.activeElement as HTMLElement | null;
    if (active && this.root.contains(active) && active.matches("input, textarea, select")) {
      this.paintRows(Date.now());
      return;
    }
    this.refresh();
  }

  private paintRows(now: number) {
    this.view.querySelectorAll<HTMLElement>("[data-task]").forEach((row) => {
      const task = this.store.data.tasks.find((t) => t.id === row.dataset.task);
      if (!task) return;
      this.paintStatus(row, taskStatus(task, now));
    });
    this.view.querySelectorAll<HTMLElement>("[data-goal]").forEach((row) => {
      const goal = this.store.data.goals.find((g) => g.id === row.dataset.goal);
      if (!goal) return;
      this.paintStatus(row, goalStatus(goal, now));
    });
    this.view.querySelectorAll<HTMLElement>("[data-custom]").forEach((row) => {
      const plan = this.store.data.custom.find((p) => p.id === row.dataset.custom);
      if (!plan) return;
      this.paintStatus(row, customStatus(plan, now));
    });
  }

  private paintStatus(row: HTMLElement, status: TaskStatus | GoalStatus) {
    row.dataset.status = status;
    const line = row.querySelector<HTMLElement>(".state-line");
    if (line && line.dataset.status !== status) {
      line.dataset.status = status;
      line.innerHTML = `<i></i>${statusText[status] ?? ""}`;
    }
  }

  private renderRailNote() {
    const progress = this.store.progress(dayKey(new Date()));
    const overdue = this.store.data.tasks.filter((t) => !t.done && taskStatus(t) === "overdue").length;
    this.root.querySelector("#plan-rail-note")!.innerHTML = `<strong>今日进度</strong>${progress.done} / ${progress.total || 0} 已完成${
      progress.active ? ` · ${progress.active} 项进行中` : ""
    }${overdue ? `<br>${overdue} 项已超时，等待处理` : ""}${this.store.storageOK ? "" : "<br>当前无法写入本地存储"}`;
  }

  /* ---------- 周计划 ---------- */

  private weeklyMarkup() {
    const goals = this.store.goals(this.week);
    const done = goals.filter((g) => g.done).length;
    const percent = goals.length ? (done / goals.length) * 100 : 0;
    const { week } = isoWeek(this.week);
    return `<div class="plan-head"><h2>周计划<small>WEEKLY OBJECTIVES</small></h2><div class="plan-big">${pad(week)}<small>WEEK</small></div></div>
      <div class="plan-toolbar">
        <button data-plan="week-prev">← 上一周</button>
        <span>${weekRange(this.week)}</span>
        <button data-plan="week-next">下一周 →</button>
        <button data-plan="week-today">回到本周</button>
        <span class="spacer"></span><span>完成 ${done} / ${goals.length}</span>
      </div>
      <div class="plan-progress"><i style="width:${percent}%"></i></div>
      <div class="plan-scroll">
        <div class="plan-section-label"><span>GOALS / 本周目标大纲</span><span>状态 / 完成时间</span></div>
        ${goals.length ? goals.map((goal, i) => this.goalRow(goal, i)).join("") : `<div class="plan-empty"><b>暂无目标</b>写下这一周想推进的方向，周一早上写最好。</div>`}
        ${this.goalEditor()}
        <div class="plan-io">
          <button data-plan="import">导入 JS 计划</button>
          <button data-plan="format">格式示例</button>
          <button data-plan="export">导出备份</button>
          <span class="spacer" style="flex:1"></span>
          <button data-plan="mode-replace" data-mode="replace" aria-pressed="${this.importMode === "replace"}">导入时替换</button>
          <button data-plan="mode-merge" data-mode="merge" aria-pressed="${this.importMode === "merge"}">导入时合并</button>
        </div>
        <div class="plan-footnote">周目标在周日 24:00 仍未完成会自动记为超时；完成后显示完成时间，也可以撤销。</div>
      </div>`;
  }

  private goalRow(goal: WeeklyGoal, index: number) {
    const status = goalStatus(goal);
    if (this.editing?.kind === "goal" && this.editing.id === goal.id) return this.goalEditor(goal);
    return `<div class="plan-row" data-status="${status}" data-goal="${goal.id}">
      <div class="plan-row-time">${pad(index + 1)}<small>GOAL</small></div>
      <div class="plan-row-main"><div class="plan-row-title">${escapeHtml(goal.title)}</div>
        <div class="plan-row-meta">${goal.detail ? `<span>${escapeHtml(goal.detail)}</span>` : "<span>本周目标</span>"}${
          goal.done && goal.completedAt ? `<span>完成于 ${timeText(goal.completedAt)}</span>` : ""
        }</div></div>
      <div class="plan-row-state">${stateLine(status)}<div class="plan-row-actions">
        <button data-plan="${goal.done ? "goal-undo" : "goal-done"}" data-id="${goal.id}">${goal.done ? "撤销完成" : "标记完成"}</button>
        <button data-plan="goal-edit" data-id="${goal.id}">编辑</button>
        <button data-plan="goal-remove" data-id="${goal.id}" class="danger">删除</button>
      </div></div></div>`;
  }

  private goalEditor(goal?: WeeklyGoal) {
    return `<form class="plan-add" data-plan-form="goal" data-id="${goal?.id ?? ""}">
      <div class="plan-add-label">${goal ? "EDIT" : "NEW"}<br>目标</div>
      <div class="plan-field">
        <input class="title-input" name="title" maxlength="120" placeholder="这一周想完成什么" value="${goal ? escapeHtml(goal.title) : ""}" required />
        <input name="detail" maxlength="400" placeholder="补充说明（可选）" value="${goal?.detail ? escapeHtml(goal.detail) : ""}" />
      </div>
      <button class="plan-submit" type="submit">${goal ? "保存" : "加入本周"}</button>
    </form>`;
  }

  /* ---------- 日计划 ---------- */

  private dailyMarkup() {
    const tasks = this.store.tasks(this.day);
    const done = tasks.filter((t) => t.done).length;
    const percent = tasks.length ? (done / tasks.length) * 100 : 0;
    const isToday = this.day === dayKey(new Date());
    const totalMinutes = tasks.reduce((sum, task) => sum + taskMinutes(task), 0);
    return `<div class="plan-head"><h2>日计划<small>DAILY SCHEDULE</small></h2><div class="plan-big">${this.day.slice(8)}<small>${weekdayText(this.day)}</small></div></div>
      <div class="plan-toolbar">
        <button data-plan="day-prev">← 前一天</button>
        <span>${dateText(this.day)} · ${weekdayText(this.day)}</span>
        <button data-plan="day-next">后一天 →</button>
        ${isToday ? "" : '<button data-plan="day-today">回到今天</button>'}
        <span class="spacer"></span><span>完成 ${done} / ${tasks.length} · 共 ${durationText(totalMinutes)}</span>
      </div>
      <div class="plan-progress"><i style="width:${percent}%"></i></div>
      <div class="plan-scroll">
        <div class="plan-section-label"><span>SCHEDULE / 当天安排</span><span>状态 / 操作</span></div>
        ${tasks.length ? tasks.map((task) => this.taskRow(task)).join("") : `<div class="plan-empty"><b>还没有安排</b>给今天留出具体的一段时间，比写下一句“好好学习”更有用。</div>`}
        ${this.taskEditor()}
        <div class="plan-io">
          <button data-plan="import">导入 JS 计划</button>
          <button data-plan="format">格式示例</button>
          <button data-plan="export">导出备份</button>
          <span style="flex:1"></span>
          <button data-plan="mode-replace" data-mode="replace" aria-pressed="${this.importMode === "replace"}">导入时替换</button>
          <button data-plan="mode-merge" data-mode="merge" aria-pressed="${this.importMode === "merge"}">导入时合并</button>
        </div>
        <div class="plan-footnote">任务到达结束时间仍未完成会自动记为超时，并在右上角提示选择状态；超时后仍可标记完成。</div>
      </div>`;
  }

  private taskRow(task: StudyTask) {
    const status = taskStatus(task);
    if (this.editing?.kind === "task" && this.editing.id === task.id) return this.taskEditor(task);
    return `<div class="plan-row" data-status="${status}" data-task="${task.id}">
      <div class="plan-row-time">${task.start}<small>${task.end}</small></div>
      <div class="plan-row-main"><div class="plan-row-title">${escapeHtml(task.title)}</div>
        <div class="plan-row-meta"><span>${durationText(taskMinutes(task))}</span>${levelMarkup(task)}${
          task.done && task.completedAt ? `<span>完成于 ${timeText(task.completedAt)}</span>` : ""
        }${task.note ? `<span>${escapeHtml(task.note)}</span>` : ""}</div></div>
      <div class="plan-row-state">${stateLine(status)}<div class="plan-row-actions">
        <button data-plan="${task.done ? "task-undo" : "task-done"}" data-id="${task.id}">${task.done ? "撤销完成" : "标记完成"}</button>
        <button data-plan="task-edit" data-id="${task.id}">编辑</button>
        <button data-plan="task-remove" data-id="${task.id}" class="danger">删除</button>
      </div></div></div>`;
  }

  private taskEditor(task?: StudyTask) {
    const date = task?.date ?? this.day;
    return `<form class="plan-add" data-plan-form="task" data-id="${task?.id ?? ""}">
      <div class="plan-add-label">${task ? "EDIT" : "NEW"}<br>任务</div>
      <div class="plan-field">
        <input class="title-input" name="title" maxlength="120" placeholder="这段时间做什么" value="${task ? escapeHtml(task.title) : ""}" required />
        <input type="time" name="start" value="${task?.start ?? "19:00"}" required aria-label="开始时间" />
        <span style="color:#b3ac9f">—</span>
        <input type="time" name="end" value="${task?.end ?? "20:00"}" required aria-label="结束时间" />
        <select name="urgency" aria-label="紧急程度">${levelOptions(["紧急 · 无", "紧急 · 略急", "紧急 · 紧急", "紧急 · 特急"], task?.urgency ?? 0)}</select>
        <select name="importance" aria-label="重要程度">${levelOptions(["重要 · 无", "重要 · 一般", "重要 · 重要", "重要 · 核心"], task?.importance ?? 0)}</select>
        <input type="date" name="date" value="${date}" aria-label="日期" />
      </div>
      <button class="plan-submit" type="submit">${task ? "保存" : "加入安排"}</button>
    </form>`;
  }

  /* ---------- 自定义时长 ---------- */

  private customMarkup() {
    const plans = this.store.customPlans();
    return `<div class="plan-head"><h2>自定义时长<small>CUSTOM RANGE</small></h2><div class="plan-big">${pad(plans.length)}<small>RANGE</small></div></div>
      <div class="plan-toolbar"><span>跨天、跨周的整段安排，按起止时间判断状态</span><span class="spacer"></span><span>已完成 ${plans.filter((p) => p.done).length} / ${plans.length}</span></div>
      <div class="plan-scroll">
        <div class="plan-section-label"><span>RANGE / 时间段</span><span>状态 / 操作</span></div>
        ${plans.length ? plans.map((plan) => this.customRow(plan)).join("") : `<div class="plan-empty"><b>暂无自定义时段</b>适合“周末两天整理错题”这类不落在单日里的事情。</div>`}
        ${this.customEditor()}
        <div class="plan-io">
          <button data-plan="import">导入 JS 计划</button>
          <button data-plan="format">格式示例</button>
          <button data-plan="export">导出备份</button>
        </div>
        <div class="plan-footnote">自定义时段到达结束时间仍未完成会自动记为超时，不弹窗提醒。</div>
      </div>`;
  }

  private customRow(plan: { id: string; title: string; startAt: string; endAt: string; done: boolean; completedAt?: number }) {
    const status = customStatus(plan);
    if (this.editing?.kind === "custom" && this.editing.id === plan.id) return this.customEditor(plan);
    const start = new Date(plan.startAt).getTime(), end = new Date(plan.endAt).getTime();
    const total = Math.max(1, Math.round((end - start) / 60000));
    const used = Math.min(total, Math.max(0, Math.round((Date.now() - start) / 60000)));
    const percent = plan.done ? 100 : (used / total) * 100;
    return `<div class="plan-row" data-status="${status}" data-custom="${plan.id}">
      <div class="plan-row-time">${plan.startAt.slice(5, 10)}<small>${plan.startAt.slice(11, 16)}</small></div>
      <div class="plan-row-main"><div class="plan-row-title">${escapeHtml(plan.title)}</div>
        <div class="plan-row-meta"><span>${timeText(start)} — ${timeText(end)}</span><span>${durationText(total)}</span>${
          plan.done && plan.completedAt ? `<span>完成于 ${timeText(plan.completedAt)}</span>` : `<span>已用 ${durationText(used)}</span>`
        }</div>
        <div class="plan-progress" style="margin:9px 0 0"><i style="width:${percent}%"></i></div></div>
      <div class="plan-row-state">${stateLine(status)}<div class="plan-row-actions">
        <button data-plan="${plan.done ? "custom-undo" : "custom-done"}" data-id="${plan.id}">${plan.done ? "撤销完成" : "标记完成"}</button>
        <button data-plan="custom-edit" data-id="${plan.id}">编辑</button>
        <button data-plan="custom-remove" data-id="${plan.id}" class="danger">删除</button>
      </div></div></div>`;
  }

  private customEditor(plan?: { id: string; title: string; startAt: string; endAt: string }) {
    const now = new Date();
    const startDefault = `${dayKey(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const end = new Date(now.getTime() + 90 * 60000);
    const endDefault = `${dayKey(end)}T${pad(end.getHours())}:${pad(end.getMinutes())}`;
    return `<form class="plan-add" data-plan-form="custom" data-id="${plan?.id ?? ""}">
      <div class="plan-add-label">${plan ? "EDIT" : "NEW"}<br>时段</div>
      <div class="plan-field">
        <input class="title-input" name="title" maxlength="120" placeholder="这段时间的目标" value="${plan ? escapeHtml(plan.title) : ""}" required />
        <input type="datetime-local" name="startAt" value="${plan?.startAt ?? startDefault}" aria-label="开始时间" required />
        <span style="color:#b3ac9f">—</span>
        <input type="datetime-local" name="endAt" value="${plan?.endAt ?? endDefault}" aria-label="结束时间" required />
      </div>
      <button class="plan-submit" type="submit">${plan ? "保存" : "加入时段"}</button>
    </form>`;
  }

  /* ---------- 交互 ---------- */

  private onClick(event: Event) {
    const target = event.target as Element;
    const sectionButton = target.closest<HTMLElement>("[data-plan-section]");
    if (sectionButton) {
      this.section = sectionButton.dataset.planSection as PlanSection;
      this.editing = null;
      this.hooks.play("ui-tick");
      this.refresh();
      return;
    }
    const actionEl = target.closest<HTMLElement>("[data-plan]");
    if (actionEl) {
      const action = actionEl.dataset.plan!;
      const id = actionEl.dataset.id ?? "";
      this.handleAction(action, id);
      return;
    }
  }

  private handleAction(action: string, id: string) {
    switch (action) {
      case "close":
        this.close();
        this.hooks.play("back");
        return;
      case "week-prev":
        this.week = shiftDay(this.week, -7);
        this.editing = null;
        break;
      case "week-next":
        this.week = shiftDay(this.week, 7);
        this.editing = null;
        break;
      case "week-today":
        this.week = mondayOf(dayKey(new Date()));
        this.editing = null;
        break;
      case "day-prev":
        this.day = shiftDay(this.day, -1);
        this.editing = null;
        break;
      case "day-next":
        this.day = shiftDay(this.day, 1);
        this.editing = null;
        break;
      case "day-today":
        this.day = dayKey(new Date());
        this.editing = null;
        break;
      case "task-done":
        this.store.setTaskDone(id, true);
        this.hooks.play("confirm");
        break;
      case "task-undo":
        this.store.setTaskDone(id, false);
        break;
      case "task-edit":
        this.editing = { kind: "task", id };
        break;
      case "task-remove":
        this.store.removeTask(id);
        this.hooks.play("back");
        break;
      case "goal-done":
        this.store.setGoalDone(id, true);
        this.hooks.play("confirm");
        break;
      case "goal-undo":
        this.store.setGoalDone(id, false);
        break;
      case "goal-edit":
        this.editing = { kind: "goal", id };
        break;
      case "goal-remove":
        this.store.removeGoal(id);
        this.hooks.play("back");
        break;
      case "custom-done":
        this.store.setCustomDone(id, true);
        this.hooks.play("confirm");
        break;
      case "custom-undo":
        this.store.setCustomDone(id, false);
        break;
      case "custom-edit":
        this.editing = { kind: "custom", id };
        break;
      case "custom-remove":
        this.store.removeCustom(id);
        this.hooks.play("back");
        break;
      case "import": {
        this.fileInput.value = "";
        // Safari 会拦截 display:none 的文件选择框，showPicker 也能绕开这一点。
        const picker = this.fileInput as HTMLInputElement & { showPicker?: () => void };
        try {
          if (typeof picker.showPicker === "function") {
            picker.showPicker();
            return;
          }
        } catch {
          // 不支持 showPicker 时退回 click。
        }
        this.fileInput.click();
        return;
      }
      case "format":
        this.download("rhine-plan-template.js", template, "text/javascript");
        this.hooks.notify("已下载计划格式示例");
        return;
      case "export":
        this.download("rhine-plan-backup.json", this.store.toJSON(), "application/json");
        this.hooks.notify("计划已导出为 JSON 备份");
        return;
      case "mode-replace":
      case "mode-merge":
        this.importMode = action === "mode-merge" ? "merge" : "replace";
        this.refresh();
        return;
      default:
        return;
    }
    this.refresh();
  }

  private download(name: string, content: string, type: string) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private async importFile() {
    const file = this.fileInput.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const payload = await parsePlanScript(text);
      const result = this.store.importPlan(payload, this.importMode === "replace");
      this.hooks.notify(
        `已${this.importMode === "replace" ? "替换" : "合并"}：周计划 ${result.goals} 条 · 日计划 ${result.tasks} 条 · 自定义 ${result.custom} 条`,
      );
      this.hooks.play("confirm");
      this.refresh();
    } catch (error) {
      this.hooks.notify(`导入失败：${(error as Error).message}`);
    }
  }

  /** 表单提交由 main 统一监听，这里负责写入。 */
  submit(form: HTMLFormElement) {
    const kind = form.dataset.planForm;
    const id = form.dataset.id ?? "";
    const data = new FormData(form);
    const text = (key: string) => String(data.get(key) ?? "").trim();
    try {
      if (kind === "task") {
        const title = text("title");
        if (!title) throw new Error("请填写任务内容");
        const start = text("start") || "19:00";
        const end = text("end") || "20:00";
        if (start === end) throw new Error("开始与结束时间不能相同");
        const patch = {
          title,
          start,
          end,
          date: text("date") || this.day,
          urgency: Number(data.get("urgency") ?? 0) as Level,
          importance: Number(data.get("importance") ?? 0) as Level,
        };
        if (id) this.store.updateTask(id, patch);
        else this.store.addTask(patch);
        this.day = patch.date;
      }
      if (kind === "goal") {
        const title = text("title");
        if (!title) throw new Error("请填写目标");
        if (id) {
          const goal = this.store.data.goals.find((g) => g.id === id);
          if (goal) {
            goal.title = title;
            goal.detail = text("detail") || undefined;
            this.store.save();
          }
        } else this.store.addGoal(this.week, title, text("detail") || undefined);
      }
      if (kind === "custom") {
        const title = text("title");
        if (!title) throw new Error("请填写目标");
        const startAt = text("startAt"), endAt = text("endAt");
        if (!startAt || !endAt || endAt <= startAt) throw new Error("结束时间需要晚于开始时间");
        if (id) {
          const plan = this.store.data.custom.find((p) => p.id === id);
          if (plan) {
            plan.title = title;
            plan.startAt = startAt;
            plan.endAt = endAt;
            this.store.save();
          }
        } else this.store.addCustom({ title, startAt, endAt });
      }
      this.editing = null;
      this.hooks.play("confirm");
      this.hooks.onChange();
      this.refresh();
    } catch (error) {
      this.hooks.notify((error as Error).message);
    }
  }
}

const template = `// Rhine Lab 学习计划导入文件
// 保存为 .js 后，在学习计划页点击「导入 JS 计划」。
// week 可以写 "2026-W50" 或任意日期（自动取所在周的周一）。
// daily 的 end 也可以用 duration（分钟）代替。

export default {
  weekly: [
    { week: "2026-W50", title: "完成数学必修二复习", detail: "重点看数列与不等式" },
    { week: "2026-W50", title: "英语作文背默 2 篇" }
  ],
  daily: [
    { date: "2026-12-11", title: "英语完形 2 篇", start: "19:30", end: "20:10", urgency: 2, importance: 3 },
    { date: "2026-12-11", title: "数学错题回顾", start: "20:20", duration: 45, urgency: 1, importance: 2 }
  ],
  custom: [
    { title: "周末整理生物错题", startAt: "2026-12-12T09:00", endAt: "2026-12-12T11:30" }
  ]
};
`;

async function parsePlanScript(text: string): Promise<unknown> {
  const trimmed = text.trim();
  if (!trimmed) throw new Error("文件是空的");
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    return JSON.parse(trimmed);
  }
  try {
    const url = URL.createObjectURL(new Blob([text], { type: "text/javascript" }));
    try {
      const module = await import(/* @vite-ignore */ url);
      if (module.default) return module.default;
      if (module.plan) return module.plan;
    } finally {
      URL.revokeObjectURL(url);
    }
    if ((window as unknown as { RHINE_PLAN?: unknown }).RHINE_PLAN) return (window as unknown as { RHINE_PLAN?: unknown }).RHINE_PLAN;
  } catch {
    // 不是 ES Module，按普通脚本执行。
  }
  const run = new Function(
    `${text}\n;return (typeof RHINE_PLAN !== "undefined" ? RHINE_PLAN : typeof plan !== "undefined" ? plan : undefined);`,
  );
  const value = run();
  if (!value) throw new Error("没有找到导出的计划数据");
  return value;
}
