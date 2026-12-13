# RhineStudy · 莱茵生命学习助手

一个跑在自己电脑上的学习工作台：把学习计划、专注计时、通用日志、音乐和插件，装进《明日方舟》莱茵生命终端风格的三维档案界面里。

所有数据保存在本机文件里，不需要注册账号，也不会上传云端。打开浏览器就能用，关掉页面数据仍然在。

> 非官方同人作品，与《明日方舟》及莱茵生命的权利方无隶属关系。原作名称、标志与设定的权利归各自权利人所有。

<img src="docs/images/main-interface.jpg" width="880" alt="RhineStudy 主界面">

*主界面：三维档案阵列、左上角时间与进行中的任务、顶部导航，以及可拖动的专注计时浮窗。*

## 适合谁

- 想要一个「看起来不像待办清单」的学习工具，但功能要真能用；
- 喜欢《明日方舟》莱茵生命的界面风格，希望桌面端有同样的氛围；
- 愿意用 Node.js 在本地跑一个网页应用，数据自己保管；
- 想给学习助手加自己的小工具（插件系统）。

如果你只需要一个能静态托管的在线网页，这个项目不太合适：文件持久化和在线音乐都依赖本地开发服务器。

## 功能

### 三维档案阵列

- 五列档案循环排列，左右切列、上下切档，支持拖动、抽取与归位、玻璃解密动画。
- 40 份档案内容改成了数学、英语、语文、物理、化学等学习主题。
- 日志类别会作为额外的列出现在档案后面：新增类别会多一列，删除类别会少一列，条目数量同步显示。
- 选中日志文件后按 Enter 或点「ACCESS FILE」，可以直接在主页面右侧阅读日志正文。
- 亮色 / 暗色两套配色，界面字号四档可调，窄窗口与手机竖屏有单独布局。

<img src="docs/images/storage-local.png" width="400" alt="数据写入本地文件夹">

*开发模式下，计划、日志、音乐与插件数据都写在项目里的 `data/` 目录。*

### 学习计划

- 周计划：每周目标大纲，可标记完成并显示完成时间；周日 24:00 未完成自动记为超时。
- 日计划：任务带起止时间、紧急程度与重要程度，状态自动在待开始 / 进行中 / 超时之间变化。
- 自定义时长：跨天、跨周的整段安排，带已用时长与进度。
- 到点提醒：任务结束时右上角滑入提示，可直接标记完成或超时；60 秒未选择会自动记为超时，之后仍可修改。
- 支持用 `.js` 文件批量导入，也可以放进项目里的 `plans/` 文件夹自动读取，或导出 JSON 备份。

<img src="docs/images/plan-today.jpg" width="560" alt="今日任务与状态">

*左上角显示当前时间与进行中的任务，右侧计划页按状态列出任务。*

<img src="docs/images/plan-editor.jpg" width="560" alt="日计划编辑">

*日计划里每条任务都可以编辑起止时间、紧急与重要程度。*

<img src="docs/images/plan-manual.jpg" width="560" alt="手动新增计划">

*手动新增一条计划，开始与结束时间可以跨天。*

<img src="docs/images/plan-js.jpg" width="560" alt="用 JS 批量导入计划">

*用 `.js` 文件一次导入整周计划，日期、开始时间和标题重复的条目会自动跳过。*

<img src="docs/images/plan-reminder.jpg" width="520" alt="任务完成提醒">

*任务到点后从右上角滑入提醒，可以直接标记完成或超时。*

### 专注计时

- 可拖动的浮窗，大号数字显示到毫秒，半透明毛玻璃背景。
- 预设 15 / 25 / 45 / 60 / 90 分钟，也可以自定义分秒。
- 四种提醒音：玻璃 / 电子 / 木铃 / 静音，可试听。
- 收起后导航栏继续显示剩余时间，刷新页面会按真实时间恢复。

<img src="docs/images/focus-timer.png" width="360" alt="专注计时浮窗">

*专注计时浮窗，可拖动、可自定义时长。*

### 通用日志

- 不限于学习：默认类别为「日记 / 学习 / 生活 / 想法」，类别名称可改、可增删。
- 每条日志有标题、简介和正文；列表 → 文档阅读 → 编辑三步操作。
- 文档视图支持「在主页面查看」，用档案详情那种右侧文档排版显示在三维界面上。
- 旧版本按档案存储的日志会自动迁移。

### 音乐

- 本地音乐：一次导入多个音频文件，保存在 `data/music/`。
- 在线音乐：酷狗音乐、QQ 音乐、网易云音乐三个来源，可在音乐页顶部切换，选择会记住。
- 音乐页占据主页面右侧：搜索、每日推荐、推荐歌单、排行榜、歌单和账号都在这里。
- 播放控制留在主页面浮窗：播放 / 暂停、上一首 / 下一首、后退 / 快进 10 秒、进度跳转、收藏、播放模式（顺序 / 单曲循环 / 随机）、歌单切换、音量。
- 账号页支持扫码登录，登录凭据保存在 `data/musicbridge/`；网易云不登录也能播放大部分曲目。
- 本地音乐播放时自动暂停环境配乐，暂停后恢复。

<img src="docs/images/music-page.jpg" width="600" alt="音乐页">

*音乐页占据主页面右侧：来源切换、搜索、推荐、歌单和账号都在这里。*

<img src="docs/images/music-player.jpg" width="380" alt="播放浮窗">

*播放控制留在浮窗上，按钮都是线条图标，支持顺序 / 单曲循环 / 随机。*

<img src="docs/images/music-search.jpg" width="400" alt="在线搜索">

*在线来源支持按歌曲、歌单、专辑、歌手搜索，结果可以直接作为歌单播放。*

<img src="docs/images/music-import.jpg" width="400" alt="本地音频导入">

*本地来源里可以一次导入多个音频文件，保存在 `data/music/`。*

<img src="docs/images/music-login.jpg" width="460" alt="扫码登录">

*账号页扫码登录，登录凭据保存在 `data/musicbridge/` 下。*

### 插件系统

- 设置里可以导入 `.js` 插件，启用 / 停用 / 移除，内置「学习倒计时」和「学习提示」两个示例。
- 插件能增加整页面板、设置区块、主页面浮窗，读写自己的数据，写入日志，监听时间与数据变化。
- 插件代码与开关保存在 `data/store.json`，也可以直接放进项目的 `plugins/` 目录。

## 快速开始

### 方式一：下载即用（推荐）

1. 到 [Releases](https://github.com/zhc-2026/RhineStudyUI/releases) 下载最新的 `RhineStudy-*.zip`；
2. 解压到一个普通文件夹（不要放在项目目录里）；
3. macOS 双击 `start-mac.command`，Windows 双击 `start-windows.cmd`。

首次运行会自动检查 Node 版本、安装依赖、下载网易云插件、准备 MusicBridge，然后打开 http://127.0.0.1:5173/ 。终端窗口不要关，关掉就等于停止服务。

<img src="docs/images/startup-mac.jpg" width="480" alt="macOS 启动脚本">

*macOS 双击 `start-mac.command`，首次运行自动完成依赖与在线音乐配置。*

<img src="docs/images/startup-windows.jpg" width="480" alt="Windows 启动脚本">

*Windows 双击 `start-windows.cmd`，脚本会先检查 Node 版本再启动。*

### 方式二：从源码运行

需要 Node.js **20.19+ 或 22.12+**（Vite 7 的要求）。

```sh
git clone https://github.com/zhc-2026/RhineStudyUI.git
cd RhineStudyUI
npm ci
npm run dev
```

也可以双击 `start-mac.command` / `start-windows.cmd`，脚本会完成同样的事情。

生产构建：

```sh
npm run build
npm run preview
```

产物在 `dist/`。注意：**文件持久化与在线音乐只在 `npm run dev` 下可用**，静态部署时会退回浏览器 localStorage，在线音乐不可用。

### 系统要求

| 项目 | 要求 |
| --- | --- |
| 操作系统 | macOS 12+、Windows 10/11、常见 Linux 桌面 |
| Node.js | 20.19+ 或 22.12+ |
| 浏览器 | Chrome、Edge、Safari 或 Firefox 的近期版本 |
| 磁盘 | 源码与依赖约 200 MB；个人数据另计 |

## 在线音乐

在线音乐不是内置接口，而是通过本机 Rhine-Music-Database 客户端自带的 MusicBridge 插件转发，本项目只做界面与代理。

1. 安装 [Rhine-Music-Database](https://github.com/Rhine-Music-Database) 客户端，并在插件市场启用「酷狗音乐」「QQ 音乐」（可选）；
2. 网易云插件由 `npm run setup` 自动下载到 `music-plugins/netease/`，首次双击启动脚本时也会自动完成；
3. 用 `npm run dev`（或启动脚本）运行本项目，在音乐页顶部切换到对应来源。

几个实际限制：

- 网易云未登录即可搜索、看每日推荐并播放大部分曲目；
- 酷狗大部分曲目可直接播放，版权 / 会员曲目需要登录；QQ 未登录时自动退回 30 秒试听；
- 账号页扫码登录，登录凭据保存在 `data/musicbridge/cookies.json`，换电脑需要重新扫码；
- 插件目录按平台自动定位：macOS 是 `~/Library/Application Support/RhineMusicDatabase/rhine.music.database/plugins/`，Windows 是 `%APPDATA%\RhineMusicDatabase\rhine.music.database\plugins\`。

## 数据与隐私

使用 `npm run dev` 时，所有数据都会写入项目内的文件：

| 文件 | 内容 |
| --- | --- |
| `data/store.json` | 学习计划、日志、专注计时、收藏、设置、插件与插件数据 |
| `data/music/index.json` | 本地音乐列表 |
| `data/music/*` | 导入的音频文件 |
| `data/musicbridge/cookies.json` | 酷狗 / QQ / 网易云的登录凭据 |

- 启动时先从 `data/` 恢复到浏览器，之后每次修改批量写回文件；
- 第一次启用时会把浏览器里已有的数据导入文件；
- `data/` 已在 `.gitignore` 中排除，换电脑时拷贝整个目录即可迁移；
- 想彻底重置：关闭页面后删除 `data/store.json` 和 `data/music/`。

## 操作与快捷键

| 操作 | 效果 |
| --- | --- |
| `P` | 打开学习计划 |
| `F` | 打开 / 收起专注计时 |
| `M` | 打开音乐（本地与在线） |
| `J` | 打开日志 |
| `/` | 档案检索 |
| `←` `→` | 切换档案列 |
| `↑` `↓` | 翻阅同类档案 |
| `Enter` | 读取档案 / 日志 |
| `Esc` | 关闭当前页面或弹窗 |

## 插件开发

插件是一个 ES Module 文件，保存为 `.js` 后在 设置 → 插件 中导入，或直接放进 `plugins/` 目录。

```js
export default {
  id: "my-plugin",
  name: "我的插件",
  version: "1.0.0",
  setup(api) {
    api.ui.addPanel({
      id: "demo",
      label: "DEMO",
      subtitle: "插件页面",
      render(root) {
        root.innerHTML = "<p>来自插件的内容</p>";
      },
    });

    api.ui.addFloatingWidget({
      id: "demo-widget",
      panelId: "demo",
      render(root) {
        root.innerHTML = "<span class='pw-value'>01</span>";
      },
    });

    api.events.on("second", (date) => {});
  },
};
```

### 插件能调用什么

| 接口 | 作用与参数 |
| --- | --- |
| `api.ui.addPanel({ id, label, glyph, subtitle, render })` | 在右上角加一个按钮，并注册一个整页面板。每次打开都会调用 `render(root)`，可以直接写 HTML。返回 `{ open, close }`。`glyph` 只接受一个字符或短符号。 |
| `api.ui.addSettingsSection({ id, title, render })` | 在设置弹窗里增加一个区块。`render(root)` 在每次打开设置时调用，适合放输入框、日期、开关，通常配合 `api.data` 保存。 |
| `api.ui.addFloatingWidget({ id, panelId, render, onClick })` | 在主页面左侧创建浮窗。`render(root)` 负责画内容；点击浮窗时执行 `onClick`，否则打开 `panelId` 面板。返回 `{ refresh, remove }`。 |
| `api.ui.refreshWidgets()` | 重新渲染所有插件浮窗。 |
| `api.ui.toast(message)` | 在右下角显示一条短提示。 |
| `api.navigate(panelId)` | 打开本插件注册过的面板。 |
| `api.events.on(name, callback)` | 监听事件，返回取消订阅函数，插件停用时会自动取消。 |
| `api.data.get(key)` / `api.data.set(key, value)` | 按插件 id 隔离的键值存储，自动 JSON 序列化并写入 `data/store.json`。 |
| `api.journal.categories()` | 读取日志类别列表（`{ id, name }`）。 |
| `api.journal.addCategory(name)` | 新增日志类别，同名会失败。 |
| `api.journal.addEntry({ title, summary, body, categoryId })` | 新建一条日志，`title` 必填。 |

事件：`second`（每秒，参数 `Date`）、`frame`（每帧，毫秒时间戳）、`plan-change`、`journal-change`。

### 边界

可以：加整页工具、设置项、主页面浮窗，读写自己的数据，写入日志，监听时间与数据变化。

暂时不能：直接操作三维场景或档案阵列、给浮窗指定任意位置、修改其他页面 DOM、删除已有日志、自定义图标 SVG、访问本地文件系统。插件运行在页面上下文，没有沙箱，只导入自己信任的文件。

完整示例见 [`plugins/study-countdown.js`](plugins/study-countdown.js) 和 [`plugins/study-tips.js`](plugins/study-tips.js)。

## 常见问题

**装完 Node 仍提示找不到或版本过低？**
脚本会自动在 `/usr/local/bin`、`/opt/homebrew/bin`、`~/.local/node/bin`、nvm 目录里挑一个满足 20.19+ 的版本。仍失败时在终端执行 `export PATH="/usr/local/bin:$PATH"`，确认 `node -v` 有输出后再双击脚本。

**macOS 提示无法打开？**
右键 → 打开，或执行 `xattr -d com.apple.quarantine start-mac.command`。

**Windows 被 SmartScreen 拦截？**
点「更多信息 → 仍要运行」。

**5173 端口被占用？**
关掉旧的终端窗口，或先结束占用端口的进程，再重新启动。

**在线音乐提示不可用？**
确认是用启动脚本 / `npm run dev` 运行的，而不是静态托管；再确认 MusicBridge 与插件目录存在，`npm run setup` 会打印检查结果。

**酷狗或 QQ 没有声音？**
这两个来源依赖客户端插件，且部分曲目需要登录或会员；网易云可以先用来验证播放链路。

**数据在哪里？怎么备份？**
全部在项目里的 `data/` 目录，整个复制即可；不要把它提交到 GitHub。

**能部署到 Vercel / GitHub Pages 吗？**
可以看界面，但文件持久化和在线音乐不可用，只适合演示。

## 与上游 RhineLabUI 的关系

本项目是 [LBEILC/RhineLabUI](https://github.com/LBEILC/RhineLabUI) 的衍生版本：三维档案阵列、开场动画、玻璃材质与视觉规范来自上游；学习计划、专注计时、日志、本地与在线音乐、插件系统、本地文件持久化、字号与暗色适配、窄屏布局由本仓库新增。40 份档案内容已替换为学习主题，原作正文不再包含。

上游的 Wallpaper Engine 壁纸版已拆分为独立仓库，本项目不包含壁纸相关功能。

## 项目结构

| 路径 | 内容 |
| --- | --- |
| `src/main.ts` | 页面状态、导航、设置、快捷键与各模块接线 |
| `src/scene.ts` | Three.js 档案阵列、抽取归位、解密与材质 |
| `src/catalog.ts` | 档案列 + 日志列的统一目录（3D 阵列的数据来源） |
| `src/study-store.ts` / `study-plan.ts` | 学习计划数据与计划页面 |
| `src/focus-timer.ts` | 专注计时浮窗与提醒音 |
| `src/journal.ts` | 日志数据、日志页面与主页面阅读视图 |
| `src/music.ts` | 音乐播放器浮窗与播放队列 |
| `src/music-page.ts` / `music.css` | 音乐页：来源切换、搜索、推荐、歌单、登录 |
| `src/online-music.ts` | 在线音乐接口封装 |
| `src/plugins.ts` | 插件加载、插件 API 与插件管理 |
| `src/persist.ts` | 浏览器数据与 `data/` 文件的双向同步 |
| `vite.config.ts` | 构建配置与本地接口（持久化、音乐代理） |
| `scripts/setup-music.mjs` | 自动安装网易云插件、准备 MusicBridge |
| `scripts/make-share.mjs` | 生成不含个人数据的分享压缩包 |
| `plugins/` | 插件示例 |
| `content/archives.json` | 档案阵列的文字内容 |
| `public/` | 模型、字体、音频与档案文本 |

## 许可与致谢

本项目基于 RhineLabUI 修改，上游代码、模型与文档采用 MIT License，版权归原作者 **Copyright (c) 2026 LBEILC**；本仓库的修改部分同样以 MIT License 提供。

代码主要由 **DeepSeek V4.1 Flash** 生成并持续迭代，需求、功能取舍、测试与验收由仓库维护者完成。

第三方内容保持各自许可：

- **Three.js**：MIT License。
- **Rolling Number**（`@kitlangton/rolling-number`）：许可见 `public/licenses/rolling-number.txt`。
- **MiSans**：小米官方字体，许可见 `public/fonts/MiSans-license.pdf`。
- **Novecento**：独立授权的商业字体，不随仓库分发。
- **《明日方舟》相关内容**：名称、标志、设定、原作视觉设计与原片音频采样归各自权利人所有，不在本项目的 MIT 授权范围内。
