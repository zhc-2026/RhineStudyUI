export type TaskStatus = "pending" | "active" | "done" | "overdue";
export type GoalStatus = "active" | "done" | "overdue";
export type Level = 0 | 1 | 2 | 3;

export interface StudyTask {
  id: string;
  date: string;
  title: string;
  start: string;
  end: string;
  urgency: Level;
  importance: Level;
  done: boolean;
  completedAt?: number;
  /** 到点弹窗里的选择；pending 表示还没选，界面保留提醒标记。 */
  ack?: "done" | "overdue";
  notified?: boolean;
  note?: string;
}

export interface WeeklyGoal {
  id: string;
  weekStart: string;
  title: string;
  detail?: string;
  done: boolean;
  completedAt?: number;
}

export interface CustomPlan {
  id: string;
  title: string;
  startAt: string;
  endAt: string;
  done: boolean;
  completedAt?: number;
}

export interface StudyData {
  version: 1;
  tasks: StudyTask[];
  goals: WeeklyGoal[];
  custom: CustomPlan[];
}

export const STORE_KEY = "rhine-study-v1";

const pad = (n: number) => String(n).padStart(2, "0");
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const minuteText = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const dateText = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return `${y}.${pad(m)}.${pad(d)}`;
};
export const weekdayText = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][new Date(y, m - 1, d).getDay()];
};
export const shiftDay = (key: string, delta: number) => {
  const [y, m, d] = key.split("-").map(Number);
  return dayKey(new Date(y, m - 1, d + delta));
};
export const mondayOf = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const back = (date.getDay() + 6) % 7;
  return shiftDay(key, -back);
};
export const weekRange = (weekStart: string) => {
  const end = shiftDay(weekStart, 6);
  return `${dateText(weekStart)} — ${dateText(end)}`;
};
export const isoWeek = (weekStart: string) => {
  const [y, m, d] = weekStart.split("-").map(Number);
  const target = new Date(y, m - 1, d);
  target.setDate(target.getDate() + 3);
  const firstThursday = new Date(target.getFullYear(), 0, 4);
  const diff = target.getTime() - firstThursday.getTime();
  const week = 1 + Math.round((diff / 86400000 - 3 + ((firstThursday.getDay() + 6) % 7)) / 7);
  return { year: target.getFullYear(), week };
};

function stamp(date: string, time: string) {
  const [y, m, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  return new Date(y, m - 1, d, h || 0, mi || 0).getTime();
}
export function taskStart(task: StudyTask) {
  return stamp(task.date, task.start || "00:00");
}
export function taskEnd(task: StudyTask) {
  const start = taskStart(task);
  let end = stamp(task.date, task.end || "23:59");
  if (end <= start) end += 86400000;
  return end;
}
export function taskMinutes(task: StudyTask) {
  return Math.max(1, Math.round((taskEnd(task) - taskStart(task)) / 60000));
}
export function taskStatus(task: StudyTask, now = Date.now()): TaskStatus {
  if (task.done) return "done";
  if (now >= taskEnd(task)) return "overdue";
  if (now >= taskStart(task)) return "active";
  return "pending";
}
export function goalStatus(goal: WeeklyGoal, now = Date.now()): GoalStatus {
  if (goal.done) return "done";
  const end = stamp(shiftDay(goal.weekStart, 7), "00:00");
  return now >= end ? "overdue" : "active";
}
export function customStatus(plan: CustomPlan, now = Date.now()): GoalStatus {
  if (plan.done) return "done";
  const end = stamp(plan.endAt.slice(0, 10), plan.endAt.slice(11, 16));
  return now >= end ? "overdue" : "active";
}
export const statusText: Record<string, string> = {
  pending: "待开始",
  active: "进行中",
  done: "已完成",
  overdue: "超时",
};
export const urgencyText = (n: Level) => (n === 3 ? "特急" : n === 2 ? "紧急" : n === 1 ? "略急" : "");
export const importanceText = (n: Level) => (n === 3 ? "核心" : n === 2 ? "重要" : n === 1 ? "一般" : "");

export function blankData(): StudyData {
  return { version: 1, tasks: [], goals: [], custom: [] };
}
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function normalizeTasks(value: unknown): StudyTask[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    const t = raw as Partial<StudyTask>;
    if (!t || typeof t.title !== "string" || !t.title.trim() || typeof t.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(t.date)) return [];
    const time = (v: unknown, fallback: string) => typeof v === "string" && /^\d{2}:\d{2}$/.test(v) ? v : fallback;
    const level = (v: unknown): Level => (v === 1 || v === 2 || v === 3 ? v : 0);
    return [{
      id: typeof t.id === "string" && t.id ? t.id : uid(),
      date: t.date,
      title: t.title.trim().slice(0, 120),
      start: time(t.start, "08:00"),
      end: time(t.end, "09:00"),
      urgency: level(t.urgency),
      importance: level(t.importance),
      done: t.done === true,
      completedAt: typeof t.completedAt === "number" ? t.completedAt : undefined,
      ack: t.ack === "done" || t.ack === "overdue" ? t.ack : undefined,
      notified: t.notified === true,
      note: typeof t.note === "string" ? t.note.slice(0, 600) : undefined,
    }];
  });
}

function normalizeGoals(value: unknown): WeeklyGoal[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    const g = raw as Partial<WeeklyGoal>;
    if (!g || typeof g.title !== "string" || !g.title.trim() || typeof g.weekStart !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(g.weekStart)) return [];
    return [{
      id: typeof g.id === "string" && g.id ? g.id : uid(),
      weekStart: mondayOf(g.weekStart),
      title: g.title.trim().slice(0, 120),
      detail: typeof g.detail === "string" ? g.detail.slice(0, 400) : undefined,
      done: g.done === true,
      completedAt: typeof g.completedAt === "number" ? g.completedAt : undefined,
    }];
  });
}

function normalizeCustom(value: unknown): CustomPlan[] {
  if (!Array.isArray(value)) return [];
  const pattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
  return value.flatMap((raw) => {
    const p = raw as Partial<CustomPlan>;
    if (!p || typeof p.title !== "string" || !p.title.trim() || typeof p.startAt !== "string" || typeof p.endAt !== "string" || !pattern.test(p.startAt) || !pattern.test(p.endAt)) return [];
    const start = p.startAt, end = p.endAt;
    if (end <= start) return [];
    return [{
      id: typeof p.id === "string" && p.id ? p.id : uid(),
      title: p.title.trim().slice(0, 120),
      startAt: start,
      endAt: end,
      done: p.done === true,
      completedAt: typeof p.completedAt === "number" ? p.completedAt : undefined,
    }];
  });
}

export class StudyStore {
  data: StudyData = blankData();
  storageOK = true;
  changed = () => {};

  constructor() {
    this.load();
  }

  private load() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) ?? "null") as Partial<StudyData> | null;
      this.data = {
        version: 1,
        tasks: normalizeTasks(raw?.tasks),
        goals: normalizeGoals(raw?.goals),
        custom: normalizeCustom(raw?.custom),
      };
    } catch {
      this.storageOK = false;
      this.data = blankData();
    }
  }

  save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(this.data));
      this.storageOK = true;
    } catch {
      this.storageOK = false;
    }
    this.changed();
  }

  tasks(date: string) {
    return this.data.tasks.filter((t) => t.date === date).sort((a, b) => taskStart(a) - taskStart(b));
  }
  goals(weekStart: string) {
    return this.data.goals.filter((g) => g.weekStart === weekStart);
  }
  customPlans() {
    return [...this.data.custom].sort((a, b) => a.startAt.localeCompare(b.startAt));
  }

  addTask(input: Partial<StudyTask> & { title: string; date: string }) {
    const task: StudyTask = {
      id: uid(),
      date: input.date,
      title: input.title.trim().slice(0, 120),
      start: input.start ?? "08:00",
      end: input.end ?? "09:00",
      urgency: input.urgency ?? 0,
      importance: input.importance ?? 0,
      done: false,
      notified: false,
      note: input.note,
    };
    this.data.tasks.push(task);
    this.save();
    return task;
  }
  updateTask(id: string, patch: Partial<StudyTask>) {
    const task = this.data.tasks.find((t) => t.id === id);
    if (!task) return;
    Object.assign(task, patch);
    if (patch.start || patch.end || patch.date) task.notified = false;
    this.save();
  }
  removeTask(id: string) {
    this.data.tasks = this.data.tasks.filter((t) => t.id !== id);
    this.save();
  }
  setTaskDone(id: string, done: boolean) {
    const task = this.data.tasks.find((t) => t.id === id);
    if (!task) return;
    task.done = done;
    task.completedAt = done ? Date.now() : undefined;
    if (done) task.ack = "done";
    this.save();
  }

  addGoal(weekStart: string, title: string, detail?: string) {
    const goal: WeeklyGoal = { id: uid(), weekStart: mondayOf(weekStart), title: title.trim().slice(0, 120), detail, done: false };
    this.data.goals.push(goal);
    this.save();
    return goal;
  }
  setGoalDone(id: string, done: boolean) {
    const goal = this.data.goals.find((g) => g.id === id);
    if (!goal) return;
    goal.done = done;
    goal.completedAt = done ? Date.now() : undefined;
    this.save();
  }
  removeGoal(id: string) {
    this.data.goals = this.data.goals.filter((g) => g.id !== id);
    this.save();
  }

  addCustom(input: { title: string; startAt: string; endAt: string }) {
    const plan: CustomPlan = { id: uid(), ...input, title: input.title.trim().slice(0, 120), done: false };
    this.data.custom.push(plan);
    this.save();
    return plan;
  }
  setCustomDone(id: string, done: boolean) {
    const plan = this.data.custom.find((p) => p.id === id);
    if (!plan) return;
    plan.done = done;
    plan.completedAt = done ? Date.now() : undefined;
    this.save();
  }
  removeCustom(id: string) {
    this.data.custom = this.data.custom.filter((p) => p.id !== id);
    this.save();
  }

  /** 到点后尚未确认的日计划任务，用于右上角弹窗。 */
  duePrompts(now = Date.now()) {
    return this.data.tasks.filter((t) => !t.done && !t.notified && now >= taskEnd(t));
  }
  markNotified(id: string) {
    const task = this.data.tasks.find((t) => t.id === id);
    if (!task) return;
    task.notified = true;
    this.save();
  }

  /** 今天的整体进度，供弹窗和页面顶部使用。 */
  progress(date: string) {
    const list = this.tasks(date);
    return {
      total: list.length,
      done: list.filter((t) => t.done).length,
      overdue: list.filter((t) => !t.done && taskStatus(t) === "overdue").length,
      active: list.filter((t) => taskStatus(t) === "active").length,
    };
  }

  toJSON() {
    return JSON.stringify(this.data, null, 2);
  }

  /** 导入脚本或 JSON 计划；replace=false 时按标题去重追加。 */
  importPlan(payload: unknown, replace: boolean) {
    const source = payload as { weekly?: unknown; daily?: unknown; custom?: unknown } | null;
    if (!source || typeof source !== "object") throw new Error("计划内容不是对象");
    const incomingTasks = normalizeTasks(
      (Array.isArray(source.daily) ? source.daily : []).map((raw) => {
        const item = raw as Partial<StudyTask> & { duration?: number };
        const date = item.date ?? dayKey(new Date());
        let end = item.end;
        if (!end && typeof item.duration === "number" && /^\d{2}:\d{2}$/.test(item.start ?? "")) {
          const [h, m] = item.start!.split(":").map(Number);
          const minutes = h * 60 + m + Math.max(1, item.duration);
          end = `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;
        }
        return { ...item, date, end };
      }),
    );
    const incomingGoals = normalizeGoals(
      (Array.isArray(source.weekly) ? source.weekly : []).map((raw) => {
        const item = raw as Partial<WeeklyGoal> & { week?: string };
        return { ...item, weekStart: item.weekStart ?? resolveWeek(item.week) };
      }),
    );
    const incomingCustom = normalizeCustom(source.custom);
    if (!incomingTasks.length && !incomingGoals.length && !incomingCustom.length) throw new Error("没有可导入的计划");
    let added = { tasks: incomingTasks.length, goals: incomingGoals.length, custom: incomingCustom.length };
    if (replace) {
      this.data.tasks = incomingTasks;
      this.data.goals = incomingGoals;
      this.data.custom = incomingCustom;
    } else {
      added = { tasks: 0, goals: 0, custom: 0 };
      const taskKeys = new Set(this.data.tasks.map((t) => `${t.date}|${t.start}|${t.title}`));
      const goalKeys = new Set(this.data.goals.map((g) => `${g.weekStart}|${g.title}`));
      const customKeys = new Set(this.data.custom.map((p) => `${p.startAt}|${p.title}`));
      for (const task of incomingTasks) {
        const key = `${task.date}|${task.start}|${task.title}`;
        if (!taskKeys.has(key)) { taskKeys.add(key); this.data.tasks.push(task); added.tasks += 1; }
      }
      for (const goal of incomingGoals) {
        const key = `${goal.weekStart}|${goal.title}`;
        if (!goalKeys.has(key)) { goalKeys.add(key); this.data.goals.push(goal); added.goals += 1; }
      }
      for (const plan of incomingCustom) {
        const key = `${plan.startAt}|${plan.title}`;
        if (!customKeys.has(key)) { customKeys.add(key); this.data.custom.push(plan); added.custom += 1; }
      }
    }
    this.save();
    return added;
  }
}

/** 兼容 week: "2026-W50" 之类的写法，转成该周周一。 */
export function resolveWeek(value: unknown): string {
  const today = dayKey(new Date());
  if (typeof value !== "string" || !value.trim()) return mondayOf(today);
  const text = value.trim();
  const iso = /^(\d{4})-?W(\d{1,2})$/.exec(text);
  if (iso) {
    const year = Number(iso[1]), week = Number(iso[2]);
    const jan4 = new Date(year, 0, 4);
    const monday = new Date(jan4.getFullYear(), 0, 4 - ((jan4.getDay() + 6) % 7));
    monday.setDate(monday.getDate() + (week - 1) * 7);
    return mondayOf(dayKey(monday));
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return mondayOf(text);
  return mondayOf(today);
}
