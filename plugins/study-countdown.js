// RhineStudy 内置插件：学习倒计时
// 这个文件就是实际运行的插件源码，可以在 设置 → 插件 中重新导入或修改。
export default {
  id: "study-countdown",
  name: "学习倒计时",
  version: "1.1.0",
  setup(api) {
    const target = () => api.data.get("target") || "2027-06-07";
    const title = () => api.data.get("title") || "目标日";
    const days = () =>
      Math.max(0, Math.ceil((new Date(target() + "T00:00:00").getTime() - Date.now()) / 86400000));

    // 主页面上的小浮窗；点击进入倒计时页面。
    api.ui.addFloatingWidget({
      id: "countdown-widget",
      panelId: "countdown",
      render(root) {
        const d = days();
        root.innerHTML = `<span class="pw-kicker"><span>COUNTDOWN</span><span>${target()}</span></span>
          <span class="pw-value">${String(d).padStart(3, "0")}</span>
          <span class="pw-label">${title()} · 还剩 ${d} 天</span>`;
      },
    });

    let lastDay = "";
    api.events.on("second", () => {
      const day = new Date().toDateString();
      if (day !== lastDay) {
        lastDay = day;
        api.ui.refreshWidgets();
      }
    });

    api.ui.addPanel({
      id: "countdown",
      label: "COUNTDOWN",
      glyph: "◷",
      subtitle: "学习倒计时",
      render(root) {
        const d = days();
        root.innerHTML = `
          <div class="plan-head"><h2>${title()}</h2><div class="plan-big">${String(d).padStart(3, "0")}<small>DAYS</small></div></div>
          <div class="plan-toolbar"><span>目标日期 ${target()}</span><span class="spacer"></span><button data-countdown-write>写入日志</button><button data-countdown-refresh>刷新</button></div>
          <div class="plan-scroll">
            <div class="plan-section-label"><span>COUNTDOWN / 距离目标</span><span>${d} 天</span></div>
            <div class="plan-empty"><b>还有 ${d} 天</b>这个页面由 plugins/study-countdown.js 生成，目标是「${title()}」。倒计时日期可以在「设置 → 学习倒计时」里修改。</div>
            <div class="plan-progress"><i style="width:${Math.max(0, Math.min(100, ((365 - d) / 365) * 100))}%"></i></div>
            <div class="plan-footnote">插件只读取自己的数据，并可以调用日志接口写入内容，不需要改主程序。</div>
          </div>`;
        root.querySelector("[data-countdown-refresh]").addEventListener("click", () => api.ui.toast("已刷新"));
        root.querySelector("[data-countdown-write]").addEventListener("click", () => {
          const category = api.journal.categories()[0];
          if (!category) {
            api.ui.toast("先在日志里建一个类别");
            return;
          }
          api.journal.addEntry({
            title: "倒计时 · 还剩 " + d + " 天",
            summary: "距离 " + title() + " 还有 " + d + " 天",
            body: "目标日期：" + target() + "\n记录时间：" + new Date().toLocaleString(),
            categoryId: category.id,
          });
          api.ui.toast("已写入日志");
        });
      },
    });

    api.ui.addSettingsSection({
      id: "countdown-settings",
      title: "学习倒计时",
      render(root) {
        root.innerHTML = `<div class="plan-field"><input class="title-input" data-countdown-title value="${title()}" placeholder="目标名称" /><input type="date" data-countdown-target value="${target()}" /></div><p class="plan-footnote">修改后立即保存，重新打开面板即可看到新的倒计时。</p>`;
        root.querySelector("[data-countdown-title]").addEventListener("change", (event) => {
          api.data.set("title", event.target.value);
          api.ui.toast("目标名称已更新");
        });
        root.querySelector("[data-countdown-target]").addEventListener("change", (event) => {
          api.data.set("target", event.target.value);
          api.ui.toast("目标日期已更新");
        });
      },
    });
  },
};
