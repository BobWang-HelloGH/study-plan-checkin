'use strict';

/**
 * 桌面青蛙学习宠物 —— 渲染进程逻辑
 * 状态机 / 任务打卡 / 倒计时 / localStorage / 交互事件
 */

const fs = require('fs');
const path = require('path');
const { ipcRenderer } = require('electron');

const STORAGE_KEY = 'frogBuddy_v1';
const PLAN_YEAR = 2026;
const LAZY_THRESHOLD_MS = 30 * 60 * 1000;   // 30 分钟无打卡 -> 偷懒提示
const LAZY_COOLDOWN_MS = 10 * 60 * 1000;    // 偷懒提示冷却，避免打扰
const CHECK_INTERVAL_MS = 60 * 1000;

// 温暖、真诚、贴合考研冲刺成年人的鼓励语（16 条）
const ENCOURAGEMENTS = [
  '太棒啦！又搞定一项，你超厉害的！',
  '一步一个脚印，今天的你又在进步！',
  '相信自己的力量，你已经做得很好了！',
  '稳住节奏，你比昨天又多走了一步。',
  '认真做完的每一件小事，都在为结果铺路。',
  '呱！这一项被你拿下了，继续稳稳向前。',
  '坚持本身就是一种实力，你正在证明它。',
  '不必完美，只要一直在往前走，就很了不起。',
  '今天的努力，考场上都会替你说话。',
  '把焦虑交给行动，你已经做得比想象中好。',
  '又完成一项！请允许自己小小地骄傲一下。',
  '你正在做正确的事，时间会给出答案。',
  '心无旁骛的样子真好看，加油，上岸人！',
  '每一个划掉的待办，都是给未来的自己送的礼物。',
  '慢慢来比较快，你现在的节奏就很好。',
  '辛苦啦，歇口气再出发，我已经为你记下这一笔。',
];

// 今日全部完成时的成就感文案
const CHEER_TEXTS = [
  '今天的计划全部完成！每天都在进步，你真的很棒！',
  '呱呱！今日任务清零！再接再厉，上岸的路被你一步步踩实了。',
  '全部完成！你今天的坚持，值得一个大大的拥抱。',
  '今日满贯！别停下，你正在成为自己想要的样子。',
  '所有任务都拿下啦！每天都在进步，明天继续闪闪发光。',
];

// 偷懒时的轻快吐槽
const LAZY_TEXTS = [
  '呱~ 是不是在偷懒呀？伸个懒腰，我们再来一项吧！',
  '我打了个哈欠……要不要也休息五分钟再继续？',
  '呱？发呆中……目标还在等你哦，慢慢来就好。',
  '小青蛙偷偷眯了一会儿，你也别太紧绷啦。',
  'Zzz……醒了醒了！一起把下一项轻轻拿下吧。',
];

// 思考/撤销时的短句
const THINKING_TEXTS = [
  '呱？我在想下一项该做什么……',
  '嗯……让我数数还剩下几项。',
  '别急，我们一项一项来。',
];

const ALL_STATE_CLASSES = [
  'state-idle', 'state-happy', 'state-cheer', 'state-lazy',
  'state-encourage', 'state-thinking',
  'encourage-wave', 'encourage-heart', 'encourage-spin',
];

const $ = (selector) => document.querySelector(selector);

const els = {
  frog: $('#frog-area'),
  speech: $('#speech'),
  speechText: $('#speech-text'),
  bubble: $('#bubble'),
  tabs: Array.from(document.querySelectorAll('.tab[data-tab]')),
  patBtn: $('#pat-btn'),
  panelCountdown: $('#panel-countdown'),
  panelTasks: $('#panel-tasks'),
  countdownText: $('#countdown-text'),
  targetInput: $('#target-input'),
  targetSave: $('#target-save'),
  taskContent: $('#task-content'),
};

/** 从数组随机取一项。 */
function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

/** 补零到两位。 */
function pad(n) {
  return String(n).padStart(2, '0');
}

/** HTML 转义，避免任务文案里的特殊字符破坏结构。 */
function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

/* ------------------------------------------------------------------ *
 * 数据加载与持久化
 * ------------------------------------------------------------------ */

/** 从内置 data/tasks.json 读取 54 条计划任务。 */
function loadTasks() {
  try {
    const file = path.join(__dirname, 'data', 'tasks.json');
    const raw = fs.readFileSync(file, 'utf8');
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.map((item, index) => ({
      index,
      date: String(item.date || ''),
      time: String(item.time || ''),
      task: String(item.task || ''),
      hours: Number(item.hours) || 0,
    }));
  } catch (error) {
    console.error('[frog] 读取任务数据失败:', error);
    return [];
  }
}

/** 默认目标日期：取计划最后一条日期，年份按 PLAN_YEAR（支持跨年计算）。 */
function deriveTargetDate(tasks) {
  const last = tasks.length ? tasks[tasks.length - 1] : null;
  const matched = last ? String(last.date).match(/(\d{1,2})\.(\d{1,2})/) : null;
  if (!matched) return `${PLAN_YEAR}-12-18`;
  return `${PLAN_YEAR}-${pad(Number(matched[1]))}-${pad(Number(matched[2]))}`;
}

/** 读取 localStorage 状态，缺失字段使用默认值。 */
function loadState() {
  const tasks = loadTasks();
  const base = {
    tasks,
    checkins: [],
    targetDate: deriveTargetDate(tasks),
    preplaced: [],
    preplaceUsed: false,
  };
  let saved = null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) saved = JSON.parse(raw);
  } catch (error) {
    console.error('[frog] 解析本地数据失败:', error);
    saved = null;
  }
  if (!saved || typeof saved !== 'object') return base;

  return {
    // 任务以内置数据为准，保证 index 与 data/tasks.json 严格对应
    tasks,
    checkins: Array.isArray(saved.checkins)
      ? saved.checkins.filter((c) => c && Number.isInteger(c.taskIndex)).map((c) => ({
          taskIndex: c.taskIndex,
          timestamp: Number(c.timestamp) || Date.now(),
        }))
      : [],
    targetDate: /^\d{4}-\d{2}-\d{2}$/.test(saved.targetDate || '') ? saved.targetDate : base.targetDate,
    preplaced: Array.isArray(saved.preplaced)
      ? saved.preplaced.filter((n) => Number.isInteger(n))
      : [],
    preplaceUsed: Boolean(saved.preplaceUsed),
  };
}

/** 保存状态：核心字段为 tasks / checkins / targetDate，附带预放任务信息。 */
function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      tasks: state.tasks,
      checkins: state.checkins,
      targetDate: state.targetDate,
      preplaced: state.preplaced,
      preplaceUsed: state.preplaceUsed,
    }));
  } catch (error) {
    console.error('[frog] 保存本地数据失败:', error);
  }
}

let state = loadState();

/* ------------------------------------------------------------------ *
 * 运行时状态
 * ------------------------------------------------------------------ */

let activeTab = 'countdown';
let bubbleOpen = false;
let frogTimer = null;
let speechTimer = null;
let blinkTimer = null;
let completionTimer = null;
let lastCheckinAt = Date.now();
let lastLazyAt = 0;
const drag = { active: false, moved: false, x: 0, y: 0 };

/* ------------------------------------------------------------------ *
 * 日期与任务工具
 * ------------------------------------------------------------------ */

/** 今天的 MM.DD。 */
function todayKey() {
  const now = new Date();
  return `${pad(now.getMonth() + 1)}.${pad(now.getDate())}`;
}

/** 某任务日期的 MM.DD 前缀。 */
function taskKey(task) {
  const matched = String(task.date || '').match(/^(\d{1,2})\.(\d{1,2})/);
  return matched ? `${pad(Number(matched[1]))}.${pad(Number(matched[2]))}` : '';
}

/** 未来 count 天的 MM.DD 列表（从明天开始）。 */
function upcomingDateKeys(count) {
  const keys = [];
  const base = new Date();
  base.setHours(0, 0, 0, 0);
  for (let i = 1; i <= count; i += 1) {
    const day = new Date(base);
    day.setDate(base.getDate() + i);
    keys.push(`${pad(day.getMonth() + 1)}.${pad(day.getDate())}`);
  }
  return keys;
}

/** 已打卡任务索引集合。 */
function checkedSet() {
  return new Set(state.checkins.map((c) => c.taskIndex));
}

/** 今日任务列表。 */
function todayTasks() {
  const key = todayKey();
  return state.tasks.filter((task) => taskKey(task) === key);
}

/** 累计打卡天数（按本地自然日去重）。 */
function totalCheckinDays() {
  const days = new Set();
  state.checkins.forEach((c) => {
    const d = new Date(c.timestamp);
    if (!Number.isNaN(d.getTime())) {
      days.add(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
    }
  });
  return days.size;
}

/** 距离目标日的天数（按本地零点计算，天然支持跨年）。 */
function daysToTarget() {
  const parts = String(state.targetDate).split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return 0;
  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

/* ------------------------------------------------------------------ *
 * 青蛙状态机 / 台词气泡
 * ------------------------------------------------------------------ */

/** 切换青蛙表情动作；durationMs>0 时自动回到 idle。 */
function setFrogState(name, variant = '', durationMs = 0) {
  if (frogTimer) {
    clearTimeout(frogTimer);
    frogTimer = null;
  }
  els.frog.classList.remove(...ALL_STATE_CLASSES);
  els.frog.classList.add(`state-${name}`);
  if (variant) els.frog.classList.add(variant);
  if (durationMs > 0) {
    frogTimer = setTimeout(() => setFrogState('idle'), durationMs);
  }
}

/** 显示台词气泡，durationMs 后自动隐藏。 */
function showSpeech(text, durationMs = 3800) {
  els.speechText.textContent = text;
  els.speech.classList.remove('hidden');
  if (speechTimer) clearTimeout(speechTimer);
  speechTimer = setTimeout(() => els.speech.classList.add('hidden'), durationMs);
}

/** 随机眨眼，让 idle 更生动。 */
function scheduleBlink() {
  if (blinkTimer) clearTimeout(blinkTimer);
  blinkTimer = setTimeout(() => {
    if (!els.frog.classList.contains('state-lazy')) {
      els.frog.classList.add('blinking');
      setTimeout(() => els.frog.classList.remove('blinking'), 190);
    }
    scheduleBlink();
  }, 1800 + Math.random() * 3600);
}

/** 摸摸头：随机偷懒或鼓励动作。 */
function patHead() {
  if (Math.random() < 0.5) {
    setFrogState('lazy', '', 4500);
    showSpeech(pick(LAZY_TEXTS), 4000);
  } else {
    const variant = pick(['encourage-wave', 'encourage-heart', 'encourage-spin']);
    setFrogState('encourage', variant, 3000);
    showSpeech(pick(ENCOURAGEMENTS), 4200);
  }
}

/** 偷懒检测：前台 + 30 分钟无打卡 + 冷却结束。 */
function checkLazy() {
  const idleMs = Date.now() - lastCheckinAt;
  const inForeground = document.hasFocus() || document.visibilityState === 'visible';
  if (idleMs >= LAZY_THRESHOLD_MS &&
      Date.now() - lastLazyAt >= LAZY_COOLDOWN_MS &&
      inForeground &&
      !els.frog.classList.contains('state-cheer')) {
    lastLazyAt = Date.now();
    setFrogState('lazy', '', 6000);
    showSpeech(pick(LAZY_TEXTS), 5200);
  }
}

/* ------------------------------------------------------------------ *
 * 气泡 / 标签页
 * ------------------------------------------------------------------ */

/** 打开或关闭气泡，并同步改变窗口尺寸。 */
function toggleBubble(forceOpen) {
  bubbleOpen = typeof forceOpen === 'boolean' ? forceOpen : !bubbleOpen;
  els.bubble.classList.toggle('hidden', !bubbleOpen);
  ipcRenderer.send('resize-window', bubbleOpen);
}

/** 切换倒计时 / 任务标签页。 */
function switchTab(tab) {
  activeTab = tab;
  els.tabs.forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === tab));
  els.panelCountdown.classList.toggle('active', tab === 'countdown');
  els.panelTasks.classList.toggle('active', tab === 'tasks');
  if (tab === 'tasks') renderTasks();
  else renderCountdown();
  setFrogState('thinking', '', 900);
}

/* ------------------------------------------------------------------ *
 * 倒计时渲染
 * ------------------------------------------------------------------ */

function renderCountdown() {
  const days = daysToTarget();
  if (days > 0) {
    els.countdownText.textContent = `距离目标还有 ${days} 天`;
    els.countdownText.classList.remove('expired');
  } else if (days === 0) {
    els.countdownText.textContent = '就是今天，全力以赴！';
    els.countdownText.classList.remove('expired');
  } else {
    els.countdownText.textContent = '已到达目标日！';
    els.countdownText.classList.add('expired');
  }
  if (document.activeElement !== els.targetInput) {
    els.targetInput.value = state.targetDate;
  }
}

/** 保存用户设置的目标日期。 */
function saveTargetDate() {
  const value = String(els.targetInput.value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    showSpeech('请输入有效的日期，例如 2026-12-18', 3600);
    return;
  }
  state.targetDate = value;
  saveState();
  renderCountdown();
  setFrogState('happy', '', 1900);
  showSpeech('目标日期已保存，我会陪你一起坚持！', 3600);
}

/* ------------------------------------------------------------------ *
 * 任务渲染
 * ------------------------------------------------------------------ */

/** 进度条片段。 */
function progressHtml(done, total) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return `<div class="progress-row">
      <span>今日进度 <strong>${done} / ${total}</strong></span>
      <span>已完成 ${pct}%</span>
    </div>
    <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>`;
}

/** 当前待办任务卡片。 */
function taskCardHtml(task) {
  return `<div class="task-card" data-index="${task.index}">
    <div class="task-date">📌 ${esc(task.date)}</div>
    <div class="task-time">⏰ ${esc(task.time)} · ${task.hours} 小时</div>
    <div class="task-name">${esc(task.task)}</div>
  </div>`;
}

/** 今日全部完成时的庆祝视图。 */
function allDoneHtml() {
  const cheer = pick(CHEER_TEXTS);
  const days = totalCheckinDays();
  const total = todayTasks().length;
  return `<div class="all-done">
      <h2>🎉 今日任务全部完成！</h2>
      <p>${esc(cheer)}</p>
      <div class="stats">
        <div class="stat"><b>${total}</b><span>今日完成任务</span></div>
        <div class="stat"><b>${days}</b><span>累计打卡天数</span></div>
      </div>
      <div class="action-row" style="justify-content:center">
        <button class="btn primary" data-action="preplace">🎁 预放明日任务</button>
        <button class="btn ghost" data-action="undo">↩️ 撤销</button>
      </div>
    </div>`;
}

/** 今天没有任务时的兜底视图。 */
function noTasksHtml(checked) {
  const options = state.tasks
    .filter((task) => !checked.has(task.index))
    .map((task) => `<option value="${task.index}">${esc(task.date.slice(0, 5))} · ${esc(task.task)}</option>`)
    .join('');
  const select = options
    ? `<select id="manual-task-select">${options}</select>`
    : `<select id="manual-task-select" disabled><option>暂无未完成任务</option></select>`;
  return `<div class="no-task">
      <h2>今天没有安排任务</h2>
      <p>可以放松一下，也可以手动打卡一条未完成任务。</p>
      <div class="manual-row">
        ${select}
        <button class="btn primary small" data-action="manual-check">打卡</button>
      </div>
      <div class="action-row" style="justify-content:center">
        <button class="btn ghost" data-action="undo">↩️ 撤销上一次打卡</button>
      </div>
    </div>`;
}

/** 预放任务区（最多 2 条）。 */
function preplaceSectionHtml(checked) {
  const items = state.preplaced.map((index) => {
    const task = state.tasks[index];
    if (!task) return '';
    const done = checked.has(index);
    return `<div class="preplace-item ${done ? 'done' : ''}">
      <div class="pi-text">
        <div class="pi-name">${esc(task.task)}</div>
        <div class="pi-meta">${esc(task.date.slice(0, 5))} · ${esc(task.time)} · ${task.hours} 小时</div>
      </div>
      <button class="pi-check" data-action="preplace-check" data-index="${index}" ${done ? 'disabled' : ''}>
        ${done ? '✓ 已完成' : '完成'}
      </button>
    </div>`;
  }).join('');

  let note = '';
  if (state.preplaceUsed && state.preplaced.every((i) => checked.has(i))) {
    note = '<div class="empty-note">今日任务已全部完成，没有更多任务啦 🌿</div>';
  }
  return `<div class="section-title">🎁 预放任务（最多 2 条）</div>${items}${note}`;
}

/** 重绘任务面板。 */
function renderTasks() {
  const checked = checkedSet();
  const today = todayTasks();
  const doneToday = today.filter((task) => checked.has(task.index)).length;
  let html = '';

  if (today.length > 0) {
    html += progressHtml(doneToday, today.length);
    const next = today.find((task) => !checked.has(task.index));
    if (next) {
      html += taskCardHtml(next);
      html += `<div class="action-row">
        <button class="btn primary" data-action="complete" data-index="${next.index}">✅ 完成</button>
        <button class="btn ghost" data-action="undo">↩️ 撤销</button>
      </div>`;
    } else {
      html += allDoneHtml();
    }
  } else {
    html += noTasksHtml(checked);
  }

  if (state.preplaced.length > 0) html += preplaceSectionHtml(checked);
  els.taskContent.innerHTML = html;

  const preplaceBtn = els.taskContent.querySelector('[data-action="preplace"]');
  if (preplaceBtn) preplaceBtn.disabled = state.preplaceUsed;
}

/* ------------------------------------------------------------------ *
 * 打卡业务逻辑
 * ------------------------------------------------------------------ */

/** 执行一条打卡：写记录、保存、播放表情与鼓励语。 */
function completeTask(index) {
  if (!Number.isInteger(index) || index < 0 || index >= state.tasks.length) return;
  if (checkedSet().has(index)) return;

  state.checkins.push({ taskIndex: index, timestamp: Date.now() });
  lastCheckinAt = Date.now();
  saveState();

  const today = todayTasks();
  const allTodayDone = today.length > 0 && today.every((task) => checkedSet().has(task.index));

  if (allTodayDone) {
    setFrogState('cheer', '', 4600);
    showSpeech(pick(CHEER_TEXTS), 5400);
  } else {
    const action = pick(['happy', 'encourage-wave', 'encourage-heart', 'encourage-spin']);
    if (action === 'happy') setFrogState('happy', '', 2300);
    else setFrogState('encourage', action, 2700);
    showSpeech(pick(ENCOURAGEMENTS), 4300);
  }
}

/** 点击“完成”：先划线淡出，约 1 秒后展示下一条。 */
function onCompleteClick(index) {
  const card = els.taskContent.querySelector('.task-card');
  if (card) card.classList.add('completing');
  completeTask(index);
  if (completionTimer) clearTimeout(completionTimer);
  completionTimer = setTimeout(() => {
    completionTimer = null;
    renderTasks();
  }, 1000);
}

/** 撤销最后一次打卡。 */
function undoCheckin() {
  const removed = state.checkins.pop();
  if (!removed) {
    showSpeech('还没有打卡记录可以撤销哦', 2600);
    return;
  }
  if (completionTimer) {
    clearTimeout(completionTimer);
    completionTimer = null;
  }
  saveState();
  setFrogState('thinking', '', 1300);
  showSpeech('已撤销上一次打卡，我们再来一次，慢慢来。', 3400);
  renderTasks();
}

/** 预放明日（或后续最近有任务日期）最多 2 条，只能预放一次。 */
function preplaceTasks() {
  if (state.preplaceUsed) return;
  const checked = checkedSet();
  const futureKeys = upcomingDateKeys(14);
  const candidates = state.tasks.filter((task) =>
    !checked.has(task.index) && futureKeys.includes(taskKey(task)));
  const chosen = candidates.slice(0, 2).map((task) => task.index);

  state.preplaced = chosen;
  state.preplaceUsed = true;
  saveState();

  setFrogState('encourage', 'encourage-heart', 2600);
  showSpeech(chosen.length
    ? `已经为你预放 ${chosen.length} 条后续任务，按自己的节奏来就好。`
    : '后面暂时没有新任务啦，先好好休息一下。', 4000);
  renderTasks();
}

/* ------------------------------------------------------------------ *
 * 事件绑定
 * ------------------------------------------------------------------ */

// 青蛙：键盘/鼠标点击切换气泡；拖动用 IPC，阈值 4px 区分点击与拖动。
els.frog.addEventListener('mousedown', (event) => {
  if (event.button !== 0) return;
  drag.active = true;
  drag.moved = false;
  drag.x = event.screenX;
  drag.y = event.screenY;
});

window.addEventListener('mousemove', (event) => {
  if (!drag.active) return;
  const dx = event.screenX - drag.x;
  const dy = event.screenY - drag.y;
  if (Math.abs(dx) > 4 || Math.abs(dy) > 4) drag.moved = true;
  if (drag.moved) {
    ipcRenderer.send('drag-move', dx, dy);
    drag.x = event.screenX;
    drag.y = event.screenY;
  }
});

window.addEventListener('mouseup', (event) => {
  if (!drag.active) return;
  drag.active = false;
  if (!drag.moved && event.target.closest && event.target.closest('#frog-area')) {
    toggleBubble();
  }
});

// 顶部原生拖拽条单击也展开气泡（便于用户发现交互）。
$('#drag-strip').addEventListener('click', () => toggleBubble(true));

els.tabs.forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});
els.patBtn.addEventListener('click', patHead);
els.targetSave.addEventListener('click', saveTargetDate);
els.targetInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') saveTargetDate();
});

// 任务面板事件委托
els.taskContent.addEventListener('click', (event) => {
  const btn = event.target.closest('button[data-action]');
  if (!btn || btn.disabled) return;
  const action = btn.dataset.action;
  const index = Number(btn.dataset.index);

  if (action === 'complete') {
    onCompleteClick(index);
  } else if (action === 'undo') {
    undoCheckin();
  } else if (action === 'preplace') {
    preplaceTasks();
  } else if (action === 'preplace-check') {
    onCompleteClick(index);
  } else if (action === 'manual-check') {
    const select = $('#manual-task-select');
    if (!select || select.value === '') {
      showSpeech('请先选择一个任务再打卡哦', 2600);
      return;
    }
    onCompleteClick(Number(select.value));
  }
});

// 托盘菜单“重置今日”：清掉今天任务的打卡记录
ipcRenderer.on('reset-today', () => {
  const todayIndexes = new Set(todayTasks().map((task) => task.index));
  state.checkins = state.checkins.filter((c) => !todayIndexes.has(c.taskIndex));
  saveState();
  if (completionTimer) {
    clearTimeout(completionTimer);
    completionTimer = null;
  }
  if (!bubbleOpen) toggleBubble(true);
  if (activeTab !== 'tasks') switchTab('tasks');
  else renderTasks();
  setFrogState('thinking', '', 1400);
  showSpeech('今日打卡已重置，重新开始也没关系，加油！', 3800);
});

/* ------------------------------------------------------------------ *
 * 初始化
 * ------------------------------------------------------------------ */

renderCountdown();
renderTasks();
scheduleBlink();
setInterval(renderCountdown, CHECK_INTERVAL_MS);
setInterval(checkLazy, CHECK_INTERVAL_MS);
setFrogState('idle');
showSpeech('呱！点我看倒计时，也可以打卡今天的任务哦~', 5200);
