# 考研冲刺 · 八天计划打卡倒计时

> 从单文件网页到桌面宠物：看一眼就知道现在该做什么，做完就打勾，一路稳稳推进到终点。零依赖、数据留在本机。

v1 是**单文件网页版**（双击即用），v2 是**桌面青蛙宠物**（常驻陪伴）。两者共享同一套 54 条、92 小时冲刺计划，打卡记录各自独立。

| 版本 | 形态 | 适合场景 | 入口 |
| --- | --- | --- | --- |
| **v2 · 学习青蛙** 🐸 | Electron 桌面宠物 | 桌面常驻、点按打卡、表情鼓励 | [`frog-buddy/`](frog-buddy/) |
| **v1 · 网页打卡** | 单个 HTML 文件 | 零安装、手机可用、导出统计 | [`task-checkin.html`](task-checkin.html) |

---

## 🐸 v2 · 学习青蛙桌面宠物（新版本）

![学习青蛙 · 今日任务打卡](docs/screenshots/07-frog-tasks.png)

一只浮在桌面上的考研冲刺学习宠物，旅行青蛙风格。点它看倒计时、逐条打卡今日任务，完成后青蛙开心跳跃并给鼓励。

- **桌面常驻**：透明无边框、永远置顶、体积小巧，可拖到任意角落；默认安静，点按才展开。
- **多表情动作**：呼吸眨眼、开心跳跃、撒花、打哈欠、挥手比心、托腮思考 6 类状态动画。
- **逐个打卡**：今日任务一次一条，完成后划线淡出、青蛙鼓励、自动滑入下一条；支持撤销与预放明日任务。
- **倒计时可改**：展开卡片即可修改目标日期，跨年也支持。
- **隐私安全**：数据只存本机 `localStorage`（`frogBuddy_v1`），不联网、不上传。

**启动**：进入 [`frog-buddy/`](frog-buddy/) 执行 `npm install && npm start`；Windows 可双击 `启动青蛙.bat`。

详细见：[青蛙项目 README](frog-buddy/README.md) · [介绍](docs/FROG-INTRODUCTION.md) · [使用文档](docs/FROG-USAGE.md)

### 青蛙效果截图

**1. 桌面闲置** —— 青蛙静静浮在桌面，冒出提示气泡。

![闲置态](docs/screenshots/05-frog-idle.png)

**2. 倒计时** —— 点开卡片显示剩余天数，可修改目标日期。

![倒计时](docs/screenshots/06-frog-countdown.png)

**3. 今日任务打卡** —— 一次一条，完成划线淡出并滑入下一条。

![今日任务](docs/screenshots/07-frog-tasks.png)

---

## 📄 v1 · 网页打卡倒计时工具

![考研冲刺 · 八天计划打卡倒计时](docs/screenshots/01-countdown-today.png)

> 一个零依赖、无需联网、双击即可打开的考研冲刺八天计划打卡工具：一任务一打卡，稳稳推进到终点。

### 功能亮点

- **倒计时与总进度**：以计划最后一天（12.18）为终点，按系统当天自动计算剩余天数；过期显示「计划已结束」，并配有今日完整日期星期与总进度条。
- **一次只做一件事**：只显示当前一个未完成任务卡（日期 / 时间段 / 任务名 / 预计时长），点击「✅ 完成打卡」后划线淡出并滑入下一项。
- **可撤销、可重来**：支持「↩️ 撤销上一次打卡」逐步回退；全部完成后可「🔄 重新开始（清空记录）」。
- **灵活导入**：粘贴金山文档 TSV、CSV、JSON，或上传 `.csv` / `.txt` / `.json` 文件，解析预览确认后一键替换任务。
- **一键恢复**：「♻️ 恢复默认计划」随时带回内置 54 条、共 92 小时的冲刺计划。
- **完成有仪式感**：全部完成后展示总数、打卡天数、总时长、首末打卡日期与跨度，并按日期分组列出清单。
- **可导出留档**：支持「⬇️ 导出 JSON」与「⬇️ 导出 CSV」（CSV 带 BOM，Excel 直接打开不乱码）。
- **零依赖、响应式**：单个 HTML 文件、原生 JS，手机与电脑都能用。

### 快速开始

1. 下载本仓库（右上角绿色 `Code` → `Download ZIP`），或直接获取 `task-checkin.html`。
2. 解压后**双击 `task-checkin.html`**，用任意现代浏览器打开。
3. 无需安装、无需构建、无需联网、无需服务器——打开即用。

### 效果截图

**1. 倒计时与今日任务** —— 顶部为倒计时、今日完整日期与总进度，下方为当前唯一任务卡。

![倒计时与今日任务](docs/screenshots/01-countdown-today.png)

**2. 打卡进度** —— 打卡后任务划线淡出、自动滑入下一项，今日完成数与进度条同步更新。

![打卡进度](docs/screenshots/02-checkin-progress.png)

**3. 导入面板** —— 支持粘贴文本或上传文件，解析后先预览再确认。

![导入面板](docs/screenshots/03-import-panel.png)

**4. 完成统计** —— 全部完成后的祝贺页，汇总打卡数据并支持导出。

![完成统计](docs/screenshots/04-completion-stats.png)

### 文档

- [v1 项目介绍](docs/INTRODUCTION.md) · [v1 使用文档](docs/USAGE.md)
- [v2 青蛙介绍](docs/FROG-INTRODUCTION.md) · [v2 使用文档](docs/FROG-USAGE.md)

---

## 🔒 数据与安全

- 所有任务与打卡记录只保存在**你本机的 `localStorage`**（v1 键 `taskCheckin_v1`，v2 键 `frogBuddy_v1`），不会上传到任何服务器。
- 刷新 / 重启记录不会丢失；但**更换浏览器、清理浏览器缓存、使用无痕模式会导致数据丢失**。
- v1 可在完成页点击「⬇️ 导出 JSON / CSV」备份；v2 请手动记录重要数据。
- 导入内容会经过 HTML 转义处理，页面不会执行导入文本中的脚本。

## 📁 目录结构

```text
study-plan-checkin/
├── task-checkin.html           # v1 单文件应用（内联 CSS + 原生 JS）
├── task-data.json              # 内置默认任务数据（54 条）
├── frog-buddy/                 # v2 桌面青蛙宠物
│   ├── main.js                 # Electron 主进程
│   ├── renderer.js             # 渲染进程（打卡/倒计时/表情）
│   ├── index.html              # 页面与青蛙内联 SVG
│   ├── styles.css              # 样式与 6 类表情动画
│   ├── frog.ico                # 五尺寸青蛙图标
│   ├── package.json            # Electron 28.3.3
│   ├── 启动青蛙.bat             # Windows 双击启动
│   ├── data/tasks.json         # 内置任务
│   ├── tools/                  # 零依赖图标/快捷方式生成脚本
│   └── README.md               # v2 说明
├── README.md                   # 项目门面（本文件）
├── CHANGELOG.md                # 更新日志
├── LICENSE                     # MIT 许可证
├── .gitignore
└── docs/
    ├── INTRODUCTION.md         # v1 详细介绍
    ├── USAGE.md                # v1 使用文档
    ├── FROG-INTRODUCTION.md    # v2 详细介绍
    ├── FROG-USAGE.md           # v2 使用文档
    └── screenshots/            # 效果截图
        ├── 01-countdown-today.png
        ├── 02-checkin-progress.png
        ├── 03-import-panel.png
        ├── 04-completion-stats.png
        ├── 05-frog-idle.png
        ├── 06-frog-countdown.png
        └── 07-frog-tasks.png
```

## 📄 许可证

本项目基于 [MIT License](LICENSE) 开源。
