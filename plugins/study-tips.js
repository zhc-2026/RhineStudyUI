// RhineStudy 插件：小事提醒
// 每隔一段时间，用右下角短提示提醒一件小事。
// 使用方法：设置 → 插件 → 导入插件 .js → 选择这个文件。
export default {
  id: "study-tips",
  name: "小事提醒",
  version: "1.0.0",
  setup(api) {
    const tips = [
      "喝口水，再看下一题。",
      "起来走两步，活动一下肩颈。",
      "看看窗外远处，让眼睛歇一会儿。",
      "把桌面上用不到的东西收一收。",
      "检查一下下一项任务是什么。",
      "深呼吸三次，再继续。",
      "翻一页错题本，只看一道题。",
      "背五个单词，不求多。",
      "把刚才的想法记进日志。",
      "坐直一点，放松手腕。",
    ];

    // 提醒间隔（分钟），保存在 data/store.json。
    const minutes = () => {
      const value = Number(api.data.get("minutes"));
      return Number.isFinite(value) && value >= 1 ? Math.min(180, value) : 15;
    };

    let seconds = 0;
    api.events.on("second", () => {
      seconds += 1;
      if (seconds < minutes() * 60) return;
      seconds = 0;
      const tip = tips[Math.floor(Math.random() * tips.length)];
      api.ui.toast(tip);
    });

    api.ui.addSettingsSection({
      id: "study-tips-settings",
      title: "小事提醒",
      render(root) {
        root.innerHTML = `
          <div class="plan-field">
            <input type="number" min="1" max="180" value="${minutes()}" data-tip-minutes />
            <span>分钟提醒一次</span>
          </div>
          <p class="plan-footnote">提醒会以右下角短提示出现，内容从固定清单里随机取。计数从插件启用或页面刷新后开始。</p>`;
        root.querySelector("[data-tip-minutes]").addEventListener("change", (event) => {
          api.data.set("minutes", Number(event.target.value));
          api.ui.toast("提醒间隔已更新");
        });
      },
    });
  },
};
