# RhineStudy · 莱茵生命学习助手

把《明日方舟》莱茵生命终端风格的三维档案界面，改造成可以日常使用的学习助手：学习计划、专注计时、通用日志、本地与在线音乐和插件系统。

本项目是 [LBEILC/RhineLabUI](https://github.com/LBEILC/RhineLabUI) 的衍生版本（fork），基于上游的视觉规范、Three.js 场景与 Blender 模型继续开发；三维档案阵列、开场动画与玻璃材质来自上游，新增功能与内容改造由本仓库维护。

> 非官方同人作品，与《明日方舟》及莱茵生命的权利方无隶属关系。原作名称、标志与设定的权利归各自权利人所有。

## 开发说明

本项目的代码主要由 **DeepSeek V4.1 Flash** 按需求生成并持续迭代：需求、功能取舍、实际测试与验收由仓库维护者完成，具体实现、重构与问题修复由模型生成。上游 RhineLabUI 的原始三维场景与视觉规范由原作者 LBEILC 创作。

## 功能

### 主界面

- 三维档案阵列：五列循环、左右切列、上下切档、抽取与归位、玻璃解密；原始 40 份档案内容已替换为数学 / 英语 / 语文 / 物理 / 化学等学习主题。
- 左上角常驻状态：当前时间、星期日期，以及正在进行中的学习任务。
- 亮色 / 暗色配色，所有新增页面均适配暗色。
- 界面字号四档可调（紧凑 / 标准 / 大 / 特大），三维画面不受影响。
- 窄窗口与手机竖屏布局：标题、导航自动收缩与换行，不重叠。

### 学习计划

- 周计划：每周目标大纲，可标记完成并显示完成时间；周日 24:00 未完成自动记为超时。
- 日计划：任务带起止时间、紧急程度与重要程度，状态自动在待开始 / 进行中 / 超时之间变化。
- 自定义时长：跨天、跨周的整段安排，带已用时长与进度。
- 到点提醒：日计划任务结束时右上角滑入提示，可直接标记完成或超时；60 秒未选择会自动记为超时并保留提醒，之后仍可修改。
- 支持用 `.js` 文件批量导入周 / 日 / 自定义计划，也可导出 JSON 备份。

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

#### 放进 plans/ 文件夹自动读取

除了手动导入，也可以像 mods 文件夹那样使用项目根目录的 `plans/`：

1. 把计划文件放进 `RhineStudy/plans/`，支持 `.js`（`export default { weekly, daily, custom }`）和 `.json`；
2. 刷新页面，启动时会自动合并进学习计划，右下角提示新增了多少条；
3. 已有相同日期、开始时间和标题的任务不会重复添加；
4. 新增文件后如果没生效，重启一次 `npm run dev`；修改已有文件刷新页面即可；
5. 构建时这些文件会被一起打包，静态版本也会读取。

格式与页面里「格式示例」下载的模板一致。

### 专注计时

- 可拖动的浮窗，大号数字显示到毫秒，半透明毛玻璃背景。
- 预设 15 / 25 / 45 / 60 / 90 分钟，也可自定义分秒。
- 四种提醒音：玻璃 / 电子 / 木铃 / 静音，可试听。
- 收起后右上角继续显示剩余时间，刷新页面按真实时间恢复。

<img src="docs/images/focus-timer.png" width="360" alt="专注计时浮窗">

*专注计时浮窗，可拖动、可自定义时长，收起后导航里继续显示剩余时间。*

### 日志

- 通用日志系统，不限于学习：默认类别为「日记 / 学习 / 生活 / 想法」，类别名称可改、可增删。
- 每条日志可编辑标题、简介和正文；列表 → 文档阅读 → 编辑三步操作。
- 文档视图支持「在主页面查看」，用档案详情那种右侧文档排版显示在三维主界面上。
- 旧版本按档案存储的日志会自动迁移。

### 音乐

- 从本地导入音频（多选），保存在 `data/music/`；在线来源为酷狗音乐、QQ 音乐与网易云音乐。
- 导航 `MUSIC`（或 `M`）同时打开右侧音乐页和主页面播放浮窗：搜索、推荐、歌单、账号都在音乐页里，播放控制留在浮窗上。
- 浮窗支持播放 / 暂停、上一首 / 下一首、后退 / 快进 10 秒、进度跳转、收藏、播放模式（顺序 / 单曲循环 / 随机）、打开或切换歌单、音量；控制按钮统一为线条图标。
- 本地音频在音乐页「本地」来源里点「导入本地音频」，也可以从浮窗的歌单面板导入。
- 音乐页顶部可以切换来源（本地 / 酷狗音乐 / QQ 音乐 / 网易云音乐），来源会记住；在线来源支持按歌曲、歌单、专辑、歌手搜索，推荐页包含每日推荐、推荐歌单、排行榜等栏目。
- 歌单、专辑、歌手条目可以展开成曲目列表，并整体加入浮窗歌单；搜索与推荐的结果也会作为临时歌单保存。
- 账号页提供二维码登录（酷狗 App、手机 QQ、微信、网易云音乐 App），登录凭据保存在 `data/musicbridge/cookies.json`；退出登录会清除对应来源的凭据。
- 网易云不登录就能搜索、看每日推荐并播放大部分曲目；酷狗、QQ 未登录时部分曲目会提示需要登录或会员。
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

在线音乐通过本机 `RhineMusicDatabase` 的 MusicBridge 插件转发，属于开发模式功能，配置方式见下文「在线音乐」。

### 插件

- 设置内可导入 `.js` 插件、启用 / 停用 / 移除，并内置一个「学习倒计时」示例。
- 插件可以增加页面、设置区、主页面浮窗，读写自己的数据，调用日志接口，监听秒 / 帧 / 计划 / 日志事件。
- 插件代码与开关保存在 `data/store.json`。

## 快速开始

需要 Node.js **20.19+ 或 22.12+**（Vite 7 的要求；20.18 能运行但会打印警告）。

```sh
npm ci
npm run dev
```

打开终端显示的地址，通常是 http://127.0.0.1:5173/ 。

也可以直接双击启动脚本：

- macOS：`start-mac.command`
- Windows：`start-windows.cmd`（内容与 `启动终端.cmd` 相同）

首次运行会自动检测 Node 版本、安装依赖、下载网易云插件并准备 MusicBridge，然后启动服务并打开浏览器。

<img src="docs/images/startup-mac.jpg" width="480" alt="macOS 启动脚本">

*macOS 双击 `start-mac.command`，首次运行自动完成依赖与在线音乐配置。*

<img src="docs/images/startup-windows.jpg" width="480" alt="Windows 启动脚本">

*Windows 双击 `start-windows.cmd`，脚本会先检查 Node 版本再启动。*

Windows 首次双击如果被 SmartScreen 拦截，点「更多信息 → 仍要运行」即可。脚本使用 UTF-8 BOM 与 CRLF 行尾，避免中文乱码和批处理解析错误。

手动执行同一套自动配置：

```sh
npm run setup
```

## 分享给别人

生成一个可以直接发给朋友的压缩包：

```sh
npm run share
```

产物在 `release/RhineStudy-<版本>-<日期>.zip`。压缩包里只有源码、脚本和静态资源，**不包含** `data/`（学习数据与登录凭据）、`node_modules/`、`dist/`、本地音乐和 `music-plugins/`。中文名的启动脚本不会进压缩包，包内使用 ASCII 名字，避免解压后乱码。

朋友收到后：

1. 安装 Node.js 20.19+ 或 22.12+；
2. 解压，macOS 双击 `start-mac.command`，Windows 双击 `start-windows.cmd`；
3. 脚本会自动装依赖、下载网易云插件、下载 MusicBridge（没有同级仓库时克隆到 `vendor/`），然后打开 http://127.0.0.1:5173/。

需要提前说明的限制：

- 账号、学习日志、音乐收藏都是各自独立的，不会跟着压缩包走；
- 网易云开箱即用；酷狗与 QQ 需要对方安装 Rhine Music Database 客户端，并在插件市场启用对应插件；
- 静态托管（Vercel 等）只能看界面和本地数据，没有在线音乐。

启动脚本常见问题：

- **装完 Node 仍提示找不到或版本过低**：脚本会自动在 `/usr/local/bin`、`/opt/homebrew/bin`、`~/.local/node/bin`、nvm 目录里挑一个满足 20.19+ 的版本。仍然失败时，在终端执行 `export PATH="/usr/local/bin:$PATH"` 再运行 `node -v` 确认能显示版本号，然后重新双击脚本。
- **旧版本 Node 排在前面**：如果机器上同时有 20.18 之类的旧版本，脚本会跳过它，改用满足要求的版本。
- **macOS 提示无法打开**：右键 → 打开；或执行 `xattr -d com.apple.quarantine start-mac.command`。
- **Windows 提示 SmartScreen**：更多信息 → 仍要运行。

生产构建：

```sh
npm run build
npm run preview
```

产物在 `dist/`。注意：**文件持久化只在 `npm run dev` 下可用**，静态托管（`dist/`）时会自动退回浏览器 localStorage。

## 在线音乐

在线音乐通过本机 Rhine-Music-Database 客户端自带的 MusicBridge 插件转发，本项目只做界面与代理，不包含音乐接口实现。

1. 安装 Rhine-Music-Database，并在它的插件市场里启用「酷狗音乐」和「QQ 音乐」。插件目录按平台自动定位：macOS 是 `~/Library/Application Support/RhineMusicDatabase/rhine.music.database/plugins/`，Windows 是 `%APPDATA%\RhineMusicDatabase\rhine.music.database\plugins\`。
2. 网易云音乐插件由 `npm run setup` 自动下载到 `music-plugins/netease/`（该目录不入库）；如果客户端插件目录里已经有网易云，项目会优先用客户端那份。
3. MusicBridge 会依次从 `../Rhine-Music-Database/MusicBridge` 和 `vendor/Rhine-Music-Database/MusicBridge` 查找，缺失时 `npm run setup` 会用 git 克隆到 `vendor/`。
4. 用 `npm run dev` 启动本项目，在音乐页顶部切换到对应来源即可搜索、浏览推荐和扫码登录。

需要手动装网易云插件时：

```sh
mkdir -p music-plugins/netease
curl -L -o /tmp/netease.rhineplugin \
  https://github.com/Rhine-Music-Database/Rhine-Plugin-Market/releases/download/v2.0.2/netease-2.1.6.rhineplugin
unzip -o /tmp/netease.rhineplugin -d music-plugins/netease
```

- 代理入口是 `vite.config.ts` 里的 `/api/musicbridge`；可以用环境变量 `RHINE_MUSICBRIDGE_ROOT` 指向其他 MusicBridge 目录，用 `RHINE_PLUGIN_ROOT` 指定客户端插件目录，用 `RHINE_NETEASE_PLUGINS` 指定网易云插件根目录。
- 未登录时可以浏览推荐歌单、排行榜并搜索歌曲；网易云大部分曲目直接可播，酷狗的版权或会员曲目、QQ 的完整播放需要登录，QQ 未登录时会自动退回试听片段。
- 酷狗的设备指纹保存在 `data/musicbridge/kugou/kugou-device.json`，插件用它换取 `dfid`；注册失败时会自动更换设备指纹并重试一次。
- QQ 插件会起一个本地服务（默认 3200 端口），本项目给它分配随机端口，避免和客户端或旧进程冲突。
- 静态构建（`dist/`）没有本地接口，在线音乐会提示不可用，本地音乐不受影响。

## 数据保存在哪里

使用 `npm run dev` 时，所有数据都会写入项目内的文件：

| 文件 | 内容 |
| --- | --- |
| `data/store.json` | 学习计划、日志、专注计时、收藏、设置、插件与插件数据 |
| `data/music/index.json` | 本地音乐列表 |
| `data/music/*` | 导入的音频文件 |
| `data/musicbridge/cookies.json` | 酷狗 / QQ 音乐的登录凭据 |

- 启动时先从 `data/` 恢复到浏览器，再创建各模块；之后每次修改批量、串行写回文件。
- 第一次启用时会把你当前浏览器里已有的数据导入文件。
- `data/` 属于个人数据，已在 `.gitignore` 中排除，**不要提交到 GitHub**。
- 想彻底重置：先关闭页面，再删除 `data/store.json` 和 `data/music/`。

<img src="docs/images/storage-local.png" width="400" alt="数据写入本地文件夹">

*开发模式下，计划、日志、音乐与插件数据都写在项目里的 `data/` 目录。*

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
| `Enter` | 读取档案 |
| `Esc` | 关闭当前页面 / 弹窗，或返回 |

## 插件开发

插件是一个 ES Module 文件，保存为 `.js` 后在 设置 → 插件 中导入。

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

    api.ui.addSettingsSection({
      id: "demo-settings",
      title: "插件设置",
      render(root) {
        root.innerHTML = "<p>插件自己的设置项</p>";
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
| `api.ui.addPanel({ id, label, glyph, subtitle, render })` | 在右上角加一个按钮，并注册一个整页面板。每次打开都会调用 `render(root)`，`root` 是面板内容容器，可以直接写 HTML。返回 `{ open, close }`。`glyph` 只接受一个字符或短符号。 |
| `api.ui.addSettingsSection({ id, title, render })` | 在设置弹窗里增加一个区块。`render(root)` 在每次打开设置时调用，适合放输入框、日期、开关等设置项，通常配合 `api.data` 保存。 |
| `api.ui.addFloatingWidget({ id, panelId, render, onClick })` | 在主页面左侧创建一个浮窗。`render(root)` 负责画内容；点击浮窗时，有 `onClick` 就执行它，否则打开 `panelId` 对应的面板。打开计划、日志、设置等页面时浮窗会自动隐藏。返回 `{ refresh, remove }`。 |
| `api.ui.refreshWidgets()` | 重新渲染所有插件浮窗，适合倒计时、天数、状态这类需要随时间更新的内容。 |
| `api.ui.toast(message)` | 在右下角显示一条短提示。 |
| `api.navigate(panelId)` | 直接打开本插件注册过的面板。 |
| `api.events.on(name, callback)` | 监听事件，返回取消订阅函数。可用事件见下表。插件停用时会自动取消。 |
| `api.data.get(key)` / `api.data.set(key, value)` | 插件自己的键值存储，按插件 id 隔离，值会自动 JSON 序列化，并写入 `data/store.json`。 |
| `api.journal.categories()` | 读取日志类别列表（`{ id, name }`）。 |
| `api.journal.addCategory(name)` | 新增一个日志类别，同名会失败。 |
| `api.journal.addEntry({ title, summary, body, categoryId })` | 新建一条日志；`title` 必填，其余可选，不传 `categoryId` 时放进第一个类别。 |

事件：

| 事件 | 触发时机与参数 |
| --- | --- |
| `second` | 每秒一次，参数是当前 `Date`。 |
| `frame` | 每个动画帧一次，参数是毫秒时间戳。适合做动画，注意省电。 |
| `plan-change` | 学习计划数据变化时。 |
| `journal-change` | 日志数据变化时。 |

### 插件能做到什么、做不到什么

可以：加整页工具（计算器、单词本、课程表）、加设置项、在主页面加浮窗卡片、读写自己的数据、调用日志接口生成记录、监听时间与数据变化。

暂时不能：直接操作三维场景或档案阵列、给浮窗指定任意位置、修改其他页面的 DOM、删除或修改已有日志（目前只有新增）、自定义图标 SVG（只能用字符）、访问本地文件系统。插件运行在页面上下文，没有沙箱，拥有和页面一样的权限，所以只导入自己信任的文件。

插件在启用时执行一次 `setup(api)`；停用或移除时，自动清理它注册的导航按钮、面板、浮窗、设置区和事件监听。插件代码与开关保存在 `data/store.json`。

完整示例见 [`plugins/study-countdown.js`](plugins/study-countdown.js)，它同时演示了面板、设置区、主页面浮窗、数据存储、事件和写入日志。更简单的例子是 [`plugins/study-tips.js`](plugins/study-tips.js)：只监听每秒事件，按设定间隔用右下角短提示提醒一件小事，适合作为自己写插件的起点。

### 直接放进项目文件夹

除了在设置里导入，也可以把 `.js` 文件直接放进项目的 `plugins/` 目录：

1. 在 `RhineStudy/plugins/` 里新建一个 `.js` 文件，按上面的格式 `export default { id, name, version, setup }`；
2. 刷新页面，插件会自动加载，右上角出现它注册的按钮或浮窗；
3. 打开 设置 → 插件，会看到它被标记为「项目文件夹」，可以在这里启用 / 停用；不需要时删除文件即可；
4. 新增文件后如果没出现，重启一次 `npm run dev`（Vite 需要重新扫描目录）；修改已有文件刷新页面即可。

项目文件夹里的插件优先于设置里导入的同 id 插件。构建时这些文件会被一起打包，所以静态版本也能使用。

## 上传到 GitHub

仓库已经按可公开的状态整理好：`data/`、`node_modules/`、`dist/`、`release/`、`music-plugins/`、`vendor/` 都在 `.gitignore` 里，学习数据、登录凭据和第三方插件不会被提交。

首次上传：

1. 在 GitHub 新建一个空仓库，**不要**勾选自动生成 README / .gitignore / License；
2. 在项目目录执行：

```sh
git init -b main
git add .
git commit -m "RhineStudy: 学习计划、专注计时、日志与在线音乐"
git remote add origin https://github.com/<你的用户名>/RhineStudy.git
git push -u origin main
```

发布可下载的分享包（推荐用 Release，不把 zip 提交进仓库）：

1. `npm run share` 生成 `release/RhineStudy-<版本>-<日期>.zip`；
2. GitHub 仓库页 → Releases → Draft a new release，标签填 `v1.0.0`，把 zip 作为附件上传；
3. Release 说明里写清：解压后双击 `start-mac.command` / `start-windows.cmd`，需要 Node.js 20.19+。

之后更新：

```sh
git add .
git commit -m "说明这次改了什么"
git push
```

几点注意：

- 所有文件都小于 100 MB（最大的模型约 3.5 MB），不需要 Git LFS；
- `.gitattributes` 固定了 `.cmd` 为 CRLF、`.command` 为 LF，clone 后启动脚本不会因换行失效；
- 仓库保留 `LICENSE` 与「许可与致谢」，上游为 MIT，修改部分同样以 MIT 发布；
- 如果只是想让别人看界面，可以接 Vercel / GitHub Pages，但文件持久化和在线音乐都不可用。

## 与上游的差异

- 新增学习计划、专注计时、通用日志、本地与在线音乐、插件系统、界面字号与暗色适配。
- 新增本地文件持久化（`data/`），上游数据只保存在浏览器。
- 40 份档案内容替换为学习主题，移除原作的档案正文；三维模型、开场动画与视觉规范沿用上游。
- 标题与品牌文字改为 RhineStudy。
- 窄窗口与移动端布局补充了品牌与导航的换行规则。

上游的 Wallpaper Engine 壁纸版已拆分为独立仓库，本项目不包含壁纸相关功能。

## 项目结构

| 路径 | 内容 |
| --- | --- |
| `src/main.ts` | 页面状态、导航、设置、快捷键与各模块接线 |
| `src/scene.ts` | Three.js 档案阵列、抽取归位、解密与材质 |
| `src/boot*.ts` | 开场动画与逐帧时间轴 |
| `src/study-store.ts` / `study-plan.ts` | 学习计划数据与计划页面 |
| `src/focus-timer.ts` | 专注计时浮窗与提醒音 |
| `src/journal.ts` | 日志数据、日志页面与主页面阅读视图 |
| `src/music.ts` | 音乐播放器浮窗与播放队列 |
| `src/music-page.ts` / `music.css` | 音乐页：来源切换、搜索、推荐、歌单、登录 |
| `src/online-music.ts` | 在线音乐接口封装（搜索、推荐、详情、播放、登录） |
| `src/plugins.ts` | 插件加载、插件 API 与插件管理 |
| `src/persist.ts` | 浏览器数据与 `data/` 文件的双向同步 |
| `vite.config.ts` | 构建配置与本地接口（持久化、`/api/music`、`/api/musicbridge`） |
| `scripts/setup-music.mjs` | 自动安装网易云插件、准备 MusicBridge |
| `scripts/make-share.mjs` | 生成不含个人数据的分享压缩包 |
| `start-mac.command` / `start-windows.cmd` | 分享包内的启动脚本（ASCII 文件名） |
| `plugins/` | 插件源码，包含内置倒计时插件 |
| `content/archives.json` | 档案阵列的文字内容 |
| `public/` | 模型、字体、音频与档案文本 |

## 已知限制

- 文件持久化依赖 `npm run dev` 的本地接口；静态部署时退回浏览器存储。
- 三维阵列前 5 列是档案，后面按日志类别排列；新增或删除日志类别会同步改变列数与列名，日志条目会随类别出现在对应列里，选中后可直接在主页面右侧阅读。
- 本地音乐以文件形式保存在 `data/music/`，换电脑需要一起拷贝。
- 在线音乐依赖开发服务器与本机 MusicBridge 插件，静态部署不可用。
- 分享包首次运行需要联网安装依赖、下载网易云插件；酷狗与 QQ 还要求对方安装客户端。
- 插件没有沙箱，拥有与页面相同的权限。

## 许可与致谢

本项目基于 [LBEILC/RhineLabUI](https://github.com/LBEILC/RhineLabUI) 修改，上游代码、模型与文档采用 MIT License，版权归原作者 **Copyright (c) 2026 LBEILC**；本仓库的修改部分同样以 MIT License 提供。

第三方内容保持各自许可：

- **Three.js**：MIT License。
- **Rolling Number**（`@kitlangton/rolling-number`）：遵循其原有许可，许可见 `public/licenses/rolling-number.txt`。
- **MiSans**：小米官方字体，许可见 `public/fonts/MiSans-license.pdf`。
- **Novecento**：独立授权的商业字体，不随仓库分发；缺少时会使用项目内置的固定字形。
- **《明日方舟》相关内容**：包括名称、标志、设定、原作视觉设计与原片音频采样，权利归各自权利人所有，不在本项目的 MIT 授权范围内。本项目为非官方同人作品。

原项目 README 中的视觉规范、Blender 源工程说明与验证记录仍适用于本仓库沿用的部分。复用时请同时遵守上游与第三方的许可要求。
