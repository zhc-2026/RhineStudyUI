import { StudyStore, dayKey, taskEnd, type StudyTask } from "./study-store";
import { escapeHtml } from "./html";

const WAIT_SECONDS = 60;

export class StudyPrompts {
  private root: HTMLElement;
  private cards = new Map<string, { element: HTMLElement; until: number; state: "ask" | "overdue" }>();

  constructor(
    private stage: HTMLElement,
    private store: StudyStore,
    private hooks: {
      notify: (message: string) => void;
      play: (sound: "ui-tick" | "confirm" | "back") => void;
      openPlan: () => void;
      onSettled: () => void;
    },
  ) {
    stage.insertAdjacentHTML("beforeend", '<div class="study-prompts" aria-live="polite"></div>');
    this.root = stage.querySelector(".study-prompts")!;
    this.root.addEventListener("click", (event) => this.onClick(event));
  }

  /** 每帧调用，内部按秒节流。 */
  private lastCheck = 0;
  tick(now = Date.now()) {
    if (now - this.lastCheck < 500) return;
    this.lastCheck = now;
    this.scan(now);
    for (const [id, card] of [...this.cards]) {
      if (card.state !== "ask") continue;
      const left = Math.max(0, Math.ceil((card.until - now) / 1000));
      const count = card.element.querySelector("[data-prompt-count]");
      if (count) count.textContent = left > 0 ? `${left} 秒后自动记为超时` : "";
      if (left === 0) this.settle(id, "auto");
    }
    // 任务被外部标记完成或删除后，移除对应卡片。
    for (const [id] of [...this.cards]) {
      const task = this.store.data.tasks.find((t) => t.id === id);
      if (!task || task.done) this.remove(id, false);
    }
  }

  private scan(now: number) {
    const today = dayKey(new Date(now));
    const yesterday = dayKey(new Date(now - 86400000));
    const due = this.store.data.tasks.filter((task) => {
      if (task.done) return false;
      if (task.date !== today && task.date !== yesterday) return false;
      if (now < taskEnd(task)) return false;
      const age = now - taskEnd(task);
      if (age > 86400000) return false;
      if (this.cards.has(task.id)) return false;
      if (task.ack) return false;
      return true;
    });
    for (const task of due) {
      const first = !task.notified;
      if (first) this.store.markNotified(task.id);
      this.show(task, now, first ? "ask" : "overdue");
    }
  }

  private show(task: StudyTask, now: number, state: "ask" | "overdue") {
    const element = document.createElement("article");
    element.className = "study-prompt";
    element.dataset.taskId = task.id;
    element.dataset.state = state;
    this.cards.set(task.id, { element, until: now + WAIT_SECONDS * 1000, state });
    this.root.appendChild(element);
    this.paint(task, state);
  }

  private paint(task: StudyTask, state: "ask" | "overdue") {
    const card = this.cards.get(task.id);
    if (!card) return;
    card.state = state;
    card.element.dataset.state = state;
    const progress = this.store.progress(task.date);
    const ended = Math.max(0, Math.round((Date.now() - taskEnd(task)) / 60000));
    card.element.innerHTML = `<div class="study-prompt-kicker"><span>${state === "ask" ? "TIME UP / 时间到" : "OVERDUE / 已超时"}</span><em>${
      state === "ask" ? `${task.start} — ${task.end}` : `已超时 ${ended} 分钟`
    }</em></div>
      <h3>${escapeHtml(task.title)}</h3>
      <p>今日进度 ${progress.done} / ${progress.total} 已完成${progress.overdue ? ` · ${progress.overdue} 项超时` : ""}${
        state === "overdue" ? " · 未选择，已自动记为超时" : ""
      }</p>
      <div class="study-prompt-actions">
        <button class="primary" data-prompt="done">完成</button>
        ${
          state === "ask"
            ? '<button data-prompt="overdue">未完成 · 超时</button>'
            : '<button data-prompt="edit">去修改</button>'
        }
        <span class="spacer"></span>
        <small data-prompt-count>${state === "ask" ? `${WAIT_SECONDS} 秒后自动记为超时` : ""}</small>
        <button data-prompt="dismiss" aria-label="关闭提示">×</button>
      </div>`;
  }

  private onClick(event: Event) {
    const button = (event.target as Element).closest<HTMLElement>("[data-prompt]");
    if (!button) return;
    const card = button.closest<HTMLElement>(".study-prompt");
    const id = card?.dataset.taskId;
    if (!id) return;
    const action = button.dataset.prompt;
    if (action === "done") this.settle(id, "done");
    if (action === "overdue") this.settle(id, "overdue");
    if (action === "edit") {
      this.hooks.openPlan();
      this.remove(id);
    }
    if (action === "dismiss") this.remove(id);
  }

  private settle(id: string, choice: "done" | "overdue" | "auto") {
    const task = this.store.data.tasks.find((t) => t.id === id);
    if (!task) return;
    if (choice === "done") {
      this.store.setTaskDone(id, true);
      this.hooks.play("confirm");
      this.hooks.notify("已标记完成");
      this.remove(id);
    } else {
      this.store.updateTask(id, { ack: "overdue" });
      this.hooks.notify(choice === "auto" ? "未选择，已自动记为超时，可稍后修改" : "已记为超时，可稍后修改");
      this.paint(task, "overdue");
    }
    this.hooks.onSettled();
  }

  private remove(id: string, animate = true) {
    const card = this.cards.get(id);
    if (!card) return;
    this.cards.delete(id);
    if (!animate) {
      card.element.remove();
      return;
    }
    card.element.dataset.leaving = "true";
    window.setTimeout(() => card.element.remove(), 220);
  }

  /** 计划页里改了状态后同步卡片。 */
  refresh() {
    for (const [id] of [...this.cards]) {
      const task = this.store.data.tasks.find((t) => t.id === id);
      if (!task || task.done) this.remove(id);
    }
  }
}
