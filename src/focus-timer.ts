export type FocusSound = "glass" | "chime" | "wood" | "none";

const SOUND_LABEL: Record<FocusSound, string> = { glass: "玻璃", chime: "电子", wood: "木铃", none: "静音" };
const PRESETS = [15, 25, 45, 60, 90];
const KEY = "rhine-focus-v1";

type Phase = "idle" | "running" | "paused" | "done";

interface FocusSaved {
  duration: number;
  remaining: number;
  deadline: number;
  phase: Phase;
  sound: FocusSound;
  x?: number;
  y?: number;
  minimized?: boolean;
}

const mmss = (ms: number) => {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

export class FocusTimer {
  private root: HTMLElement;
  private digits: HTMLElement;
  private mainTime: HTMLElement;
  private msTime: HTMLElement;
  private stateText: HTMLElement;
  private meta: HTMLElement;
  private rule: HTMLElement;
  private config: HTMLElement;
  private duration = 25 * 60000;
  private remaining = 25 * 60000;
  private deadline = 0;
  private phase: Phase = "idle";
  private sound: FocusSound = "glass";
  private openState = false;
  private minimized = false;
  private context?: AudioContext;
  private dragging = false;

  constructor(
    private stage: HTMLElement,
    private hooks: { notify: (message: string) => void; onFinish: (minutes: number) => void; onState: () => void },
  ) {
    stage.insertAdjacentHTML(
      "beforeend",
      `<aside class="focus-timer" role="region" aria-label="专注计时" data-open="false" data-min="false" hidden>
        <div class="focus-grip" data-focus="grip">
          <div class="focus-kicker"><span>FOCUS SESSION</span><b data-focus-state>准备开始</b></div>
          <button class="focus-expand" data-focus="minimize">展开</button>
          <span class="focus-drag-hint">DRAG</span>
        </div>
        <div class="focus-digits"><span data-focus-main>25:00</span><span class="focus-ms" data-focus-ms>.000</span><small>专注时长 / 25 分钟</small></div>
        <div class="focus-rule"><i style="width:0%"></i></div>
        <div class="focus-meta"><span>剩余 25:00</span><span>提醒 玻璃</span></div>
        <div class="focus-actions">
          <button class="primary" data-focus="toggle">开始</button>
          <button data-focus="reset">重置</button>
          <button data-focus="config">时长与提醒</button>
          <span class="spacer"></span>
          <button data-focus="minimize" aria-label="收起计时器">收起</button>
          <button data-focus="close" aria-label="关闭计时器">关闭</button>
        </div>
        <div class="focus-config" hidden>
          <div class="focus-config-row"><span>时长</span><div class="preset-set">${PRESETS.map(
            (m) => `<button data-focus="preset" data-minutes="${m}">${m} 分</button>`,
          ).join("")}</div></div>
          <div class="focus-config-row"><span>自定义</span>
            <input type="number" min="1" max="180" step="1" value="25" data-focus-input="minutes" aria-label="自定义分钟" /><span>分</span>
            <input type="number" min="0" max="59" step="1" value="0" data-focus-input="seconds" aria-label="自定义秒" /><span>秒</span>
            <button data-focus="apply">应用</button>
          </div>
          <div class="focus-config-row"><span>提醒</span><div class="preset-set">${(Object.keys(SOUND_LABEL) as FocusSound[])
            .map((s) => `<button data-focus="sound" data-sound="${s}">${SOUND_LABEL[s]}</button>`)
            .join("")}<button data-focus="preview">试听</button></div></div>
          <p class="focus-note">到点后只播放一次预设声音，不循环。收起后仍会继续计时，右上角 FOCUS 会显示剩余时间。</p>
        </div>
      </aside>`,
    );
    this.root = stage.querySelector(".focus-timer")!;
    this.digits = this.root.querySelector(".focus-digits")!;
    this.mainTime = this.root.querySelector("[data-focus-main]")!;
    this.msTime = this.root.querySelector("[data-focus-ms]")!;
    this.stateText = this.root.querySelector("[data-focus-state]")!;
    this.meta = this.root.querySelector(".focus-meta")!;
    this.rule = this.root.querySelector(".focus-rule i")!;
    this.config = this.root.querySelector(".focus-config")!;
    this.root.addEventListener("click", (event) => this.onClick(event));
    this.bindDrag();
    window.addEventListener("resize", () => {
      if (this.openState) this.clampPosition();
    });
    this.restore();
  }

  get isOpen() {
    return this.openState;
  }

  get sessionRunning() {
    return this.phase === "running";
  }

  private restore() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as FocusSaved | null;
      if (!saved) return;
      if (["idle", "running", "paused", "done"].includes(saved.phase)) this.phase = saved.phase;
      if (Number.isFinite(saved.duration) && saved.duration >= 60000 && saved.duration <= 180 * 60000) this.duration = saved.duration;
      if (Number.isFinite(saved.remaining) && saved.remaining >= 0) this.remaining = saved.remaining;
      if (Number.isFinite(saved.deadline) && saved.deadline > 0) this.deadline = saved.deadline;
      if (saved.sound && saved.sound in SOUND_LABEL) this.sound = saved.sound;
      this.minimized = saved.minimized === true;
      if (Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
        this.root.style.left = `${saved.x}px`;
        this.root.style.top = `${saved.y}px`;
      }
      if (this.phase === "running" && this.deadline <= Date.now()) {
        this.remaining = 0;
        this.phase = "done";
      }
    } catch {
      // 读不到就按默认值开始。
    }
    this.syncConfigInputs();
    this.render();
  }

  private save() {
    const saved: FocusSaved = {
      duration: this.duration,
      remaining: this.remaining,
      deadline: this.deadline,
      phase: this.phase,
      sound: this.sound,
      x: this.root.style.left ? parseFloat(this.root.style.left) : undefined,
      y: this.root.style.top ? parseFloat(this.root.style.top) : undefined,
      minimized: this.minimized,
    };
    try {
      localStorage.setItem(KEY, JSON.stringify(saved));
    } catch {
      // 存储不可用时仍然可以在本次会话使用。
    }
  }

  open() {
    if (this.openState) return;
    this.openState = true;
    this.root.hidden = false;
    this.placeDefault();
    requestAnimationFrame(() => {
      this.root.dataset.open = "true";
      this.root.querySelector<HTMLElement>('[data-focus="toggle"]')?.focus({ preventScroll: true });
    });
    this.render();
    this.hooks.onState();
  }

  close() {
    if (!this.openState) return;
    this.openState = false;
    this.root.dataset.open = "false";
    this.save();
    window.setTimeout(() => {
      if (!this.openState) this.root.hidden = true;
    }, 220);
    this.hooks.onState();
  }

  toggle() {
    this.openState ? this.close() : this.open();
  }

  private placeDefault() {
    if (this.root.style.left) {
      this.clampPosition();
      return;
    }
    const width = this.root.getBoundingClientRect().width || 348;
    this.root.style.left = `${Math.max(24, this.stage.clientWidth - width - 59)}px`;
    this.root.style.top = "190px";
  }

  private clampPosition() {
    const width = this.root.offsetWidth || 348;
    const height = this.root.offsetHeight || 260;
    const left = Math.min(Math.max(0, parseFloat(this.root.style.left || "0")), Math.max(0, this.stage.clientWidth - width));
    const top = Math.min(Math.max(0, parseFloat(this.root.style.top || "0")), Math.max(0, this.stage.clientHeight - height));
    this.root.style.left = `${left}px`;
    this.root.style.top = `${top}px`;
  }

  private bindDrag() {
    this.root.addEventListener("pointerdown", (event) => {
      const target = event.target as Element;
      if (!this.minimized && !target.closest(".focus-grip")) return;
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
        const dx = (e.clientX - startX) / scale;
        const dy = (e.clientY - startY) / scale;
        this.root.style.left = `${originLeft + dx}px`;
        this.root.style.top = `${originTop + dy}px`;
      };
      const up = () => {
        this.dragging = false;
        this.root.releasePointerCapture(pointer.pointerId);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        this.clampPosition();
        this.save();
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    });
  }

  private onClick(event: Event) {
    const button = (event.target as Element).closest<HTMLElement>("[data-focus]");
    if (!button) return;
    const action = button.dataset.focus;
    if (action === "toggle") {
      this.toggleClock();
      return;
    }
    if (action === "reset") {
      this.phase = "idle";
      this.remaining = this.duration;
      this.deadline = 0;
      this.hooks.notify("计时已重置");
    }
    if (action === "config") {
      const open = this.config.hidden;
      this.config.hidden = !open;
      button.setAttribute("aria-pressed", String(open));
      if (open) this.syncConfigInputs();
    }
    if (action === "preset") {
      this.setDuration(Number(button.dataset.minutes ?? 25) * 60000);
    }
    if (action === "apply") this.applyCustom();
    if (action === "sound") {
      this.sound = (button.dataset.sound as FocusSound) ?? "glass";
      this.playChime();
    }
    if (action === "preview") this.playChime();
    if (action === "minimize") {
      this.minimized = !this.minimized;
      this.root.dataset.min = String(this.minimized);
      this.root.querySelectorAll<HTMLElement>('[data-focus="minimize"]').forEach((el) => {
        el.textContent = this.minimized ? "展开" : "收起";
      });
    }
    if (action === "close") {
      this.close();
      return;
    }
    this.render();
    this.save();
  }

  private toggleClock() {
    const now = Date.now();
    if (this.phase === "running") {
      this.phase = "paused";
      this.remaining = Math.max(0, this.deadline - now);
      this.deadline = 0;
    } else {
      const remaining = this.phase === "paused" ? this.remaining : this.duration;
      this.phase = "running";
      this.remaining = remaining;
      this.deadline = now + remaining;
      this.unlockAudio();
    }
    this.render();
    this.save();
    this.hooks.onState();
  }

  private setDuration(ms: number) {
    if (this.phase === "running") {
      this.hooks.notify("请先暂停或重置计时，再修改时长");
      return;
    }
    this.duration = Math.min(180 * 60000, Math.max(10000, ms));
    this.remaining = this.duration;
    this.phase = "idle";
    this.deadline = 0;
    this.syncConfigInputs();
    this.render();
    this.save();
  }

  private applyCustom() {
    const minutes = this.root.querySelector<HTMLInputElement>('[data-focus-input="minutes"]')?.valueAsNumber ?? 25;
    const seconds = this.root.querySelector<HTMLInputElement>('[data-focus-input="seconds"]')?.valueAsNumber ?? 0;
    const total = Math.round(minutes) * 60000 + Math.round(seconds) * 1000;
    if (!Number.isFinite(total) || total < 10000) {
      this.hooks.notify("时长至少 10 秒");
      return;
    }
    this.setDuration(total);
    this.hooks.notify(`已设为 ${mmss(this.duration)}`);
  }

  private syncConfigInputs() {
    const total = Math.ceil(this.duration / 1000);
    const minutes = this.root.querySelector<HTMLInputElement>('[data-focus-input="minutes"]');
    const seconds = this.root.querySelector<HTMLInputElement>('[data-focus-input="seconds"]');
    if (minutes) minutes.value = String(Math.floor(total / 60));
    if (seconds) seconds.value = String(total % 60);
    this.root.querySelectorAll<HTMLElement>("[data-focus='preset']").forEach((button) => {
      button.setAttribute("aria-pressed", String(Number(button.dataset.minutes) * 60000 === this.duration));
    });
    this.root.querySelectorAll<HTMLElement>("[data-focus='sound']").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.sound === this.sound));
    });
  }

  private renderDigits() {
    const left = this.phase === "running" ? Math.max(0, this.deadline - Date.now()) : this.remaining;
    const total = Math.floor(left / 1000);
    this.mainTime.textContent = `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
    this.msTime.textContent = `.${String(Math.floor(left % 1000)).padStart(3, "0")}`;
    return left;
  }

  private render() {
    const left = this.renderDigits();
    const caption = this.digits.querySelector("small")!;
    caption.textContent =
      this.phase === "running" ? "专注进行中" : this.phase === "paused" ? "已暂停" : this.phase === "done" ? "本段已完成" : `专注时长 / ${mmss(this.duration)}`;
    this.stateText.textContent =
      this.phase === "running" ? "进行中" : this.phase === "paused" ? "已暂停" : this.phase === "done" ? "已完成" : "准备开始";
    const elapsed = Math.max(0, this.duration - left);
    this.rule.style.width = `${this.duration ? Math.min(100, (elapsed / this.duration) * 100) : 0}%`;
    this.meta.innerHTML = `<span>剩余 ${mmss(left)}</span><span>提醒 ${SOUND_LABEL[this.sound]}</span><span>时长 ${mmss(this.duration)}</span>`;
    const toggle = this.root.querySelector<HTMLElement>('[data-focus="toggle"]');
    if (toggle) toggle.textContent = this.phase === "running" ? "暂停" : this.phase === "paused" ? "继续" : this.phase === "done" ? "再来一段" : "开始";
    this.root.dataset.phase = this.phase;
    this.root.querySelector(".focus-digits")!.setAttribute("aria-label", `剩余 ${mmss(left)}`);
  }

  private lastTick = -1;
  tick(now = Date.now()) {
    const second = Math.floor(now / 1000);
    if (this.phase !== "running") {
      if (second === this.lastTick) return;
      this.lastTick = second;
      this.render();
      return;
    }
    this.renderDigits();
    if (second === this.lastTick) return;
    this.lastTick = second;
    this.remaining = Math.max(0, this.deadline - now);
    if (this.remaining === 0) {
      this.phase = "done";
      this.deadline = 0;
      this.render();
      this.save();
      this.playChime();
      this.hooks.onFinish(Math.round(this.duration / 60000));
      this.hooks.notify("专注结束，休息一下");
      this.hooks.onState();
      return;
    }
    this.render();
  }

  navLabel() {
    if (this.phase === "running") return mmss(Math.max(0, this.deadline - Date.now()));
    if (this.phase === "paused") return `暂停 ${mmss(this.remaining)}`;
    return "";
  }

  private unlockAudio() {
    try {
      this.context ??= new AudioContext();
      if (this.context.state === "suspended") void this.context.resume();
    } catch {
      // 没有音频上下文时静默降级。
    }
  }

  playChime() {
    if (this.sound === "none") return;
    this.unlockAudio();
    const ctx = this.context;
    if (!ctx) return;
    const tone = (frequency: number, start: number, length: number, type: OscillatorType, gain: number) => {
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(frequency, ctx.currentTime + start);
      amp.gain.setValueAtTime(0, ctx.currentTime + start);
      amp.gain.linearRampToValueAtTime(gain, ctx.currentTime + start + 0.012);
      amp.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + length);
      osc.connect(amp).connect(ctx.destination);
      osc.start(ctx.currentTime + start);
      osc.stop(ctx.currentTime + start + length + 0.02);
    };
    if (this.sound === "glass") {
      tone(1244, 0, 0.5, "sine", 0.16);
      tone(1864, 0.035, 0.42, "sine", 0.09);
      tone(2489, 0.07, 0.3, "sine", 0.05);
    } else if (this.sound === "chime") {
      tone(659, 0, 0.42, "triangle", 0.14);
      tone(988, 0.16, 0.5, "triangle", 0.11);
    } else {
      tone(392, 0, 0.16, "square", 0.07);
      tone(330, 0.14, 0.22, "square", 0.05);
    }
  }
}
