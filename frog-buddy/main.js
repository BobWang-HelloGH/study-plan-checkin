'use strict';

/**
 * 桌面青蛙学习宠物 —— Electron 主进程
 * 职责：无边框透明置顶窗口、窗口尺寸切换、拖动 IPC、系统托盘。
 */

const { app, BrowserWindow, Tray, Menu, ipcMain, screen, nativeImage } = require('electron');
const path = require('path');
const zlib = require('zlib');

// 窗口尺寸：收起时只露出青蛙；展开后卡片/台词向上生长，青蛙屏幕位置保持不变。
const IDLE_WIDTH = 172;
const IDLE_HEIGHT = 214;
const OPEN_WIDTH = 336;
const OPEN_HEIGHT = 548;

// 窗口与托盘共用的青蛙图标（多尺寸 ICO，由 tools/gen_icon.py 生成）。
const FROG_ICON = path.join(__dirname, 'frog.ico');

let win = null;
let tray = null;
let isExpanded = false;
let alwaysOnTop = true;
let isQuitting = false;

/* ------------------------------------------------------------------ *
 * 托盘图标：优先读取 frog.ico；下方内存绘制函数仅作为文件缺失时的兜底。
 * ------------------------------------------------------------------ */

/** 生成 CRC32 查找表（懒加载）。 */
function getCrcTable() {
  if (!getCrcTable.cache) {
    const table = [];
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[n] = c >>> 0;
    }
    getCrcTable.cache = table;
  }
  return getCrcTable.cache;
}

/** 计算 CRC32 校验值。 */
function crc32(buf) {
  const table = getCrcTable();
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** 组装一个 PNG chunk。 */
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

/** 兜底：画一个圆润的黄绿色小青蛙，返回 nativeImage。 */
function createFallbackTrayIcon() {
  const size = 32;
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);

  for (let y = 0; y < size; y += 1) {
    const row = y * stride;
    raw[row] = 0; // PNG filter: None
    for (let x = 0; x < size; x += 1) {
      const i = row + 1 + x * 4;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;

      // 头（大圆）+ 两只眼睛鼓包（小圆）
      const head = (x - 16) * (x - 16) + (y - 17) * (y - 17) <= 12 * 12;
      const eyeL = (x - 11) * (x - 11) + (y - 9) * (y - 9) <= 5 * 5;
      const eyeR = (x - 21) * (x - 21) + (y - 9) * (y - 9) <= 5 * 5;

      if (head || eyeL || eyeR) {
        r = 138; g = 206; b = 96; a = 255;
        // 浅色肚皮
        if ((x - 16) * (x - 16) + (y - 21) * (y - 21) <= 7 * 7) {
          r = 224; g = 244; b = 178;
        }
        // 眼白 + 瞳孔
        const pupils = [[11, 9], [21, 9]];
        for (let p = 0; p < pupils.length; p += 1) {
          const edx = x - pupils[p][0];
          const edy = y - pupils[p][1];
          if (edx * edx + edy * edy <= 3 * 3) {
            r = 255; g = 255; b = 255;
            if (edx * edx + edy * edy <= 1 * 1) {
              r = 40; g = 52; b = 40;
            }
          }
        }
        // 腮红
        if (((x - 8) * (x - 8) + (y - 19) * (y - 19) <= 3 * 3) ||
            ((x - 24) * (x - 24) + (y - 19) * (y - 19) <= 3 * 3)) {
          r = 246; g = 150; b = 150;
        }
      }

      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
      raw[i + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  return nativeImage.createFromBuffer(png);
}

/** 读取多尺寸 frog.ico 作为托盘图标；文件异常时退回内存生成的图标。 */
function createTrayIcon() {
  try {
    const icon = nativeImage.createFromPath(FROG_ICON);
    if (!icon.isEmpty()) return icon;
  } catch (error) {
    console.warn('[frog] 读取 frog.ico 失败:', error);
  }
  return createFallbackTrayIcon();
}

/* ------------------------------------------------------------------ *
 * 窗口 / 托盘行为
 * ------------------------------------------------------------------ */

/** 刷新托盘右键菜单（置顶标签会随状态变化）。 */
function buildTrayMenu() {
  const template = [
    {
      label: '显示 / 隐藏',
      click: () => toggleWindow(),
    },
    {
      label: alwaysOnTop ? '取消置顶' : '开启置顶',
      click: () => {
        alwaysOnTop = !alwaysOnTop;
        if (win && !win.isDestroyed()) win.setAlwaysOnTop(alwaysOnTop);
        buildTrayMenu();
      },
    },
    {
      label: '重置今日',
      click: () => {
        if (!win || win.isDestroyed()) return;
        if (!win.isVisible()) win.show();
        win.focus();
        win.webContents.send('reset-today');
      },
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ];
  if (tray) tray.setContextMenu(Menu.buildFromTemplate(template));
}

/** 托盘图标单击：切换显示/隐藏。 */
function toggleWindow() {
  if (!win || win.isDestroyed()) return;
  if (win.isVisible()) {
    win.hide();
  } else {
    win.show();
    win.focus();
  }
}

/**
 * 展开/收起气泡。青蛙固定在窗口底部且水平居中，窗口以青蛙中心为锚点
 * 向上生长/收回，因此青蛙的屏幕中心坐标保持不变；展开时检查工作区
 * 顶部与左右边缘，若越界则把窗口（连同青蛙）整体平移回工作区。
 */
function resizeWindow(expanded) {
  if (!win || win.isDestroyed()) return;
  const bounds = win.getBounds();
  const targetW = expanded ? OPEN_WIDTH : IDLE_WIDTH;
  const targetH = expanded ? OPEN_HEIGHT : IDLE_HEIGHT;
  // 青蛙在窗口内水平居中、贴底，故以“当前青蛙中心 + 底边”为锚点。
  const centerX = bounds.x + bounds.width / 2;
  const bottom = bounds.y + bounds.height;
  let x = Math.round(centerX - targetW / 2);
  let y = bottom - targetH;

  if (expanded) {
    const display = screen.getDisplayMatching(bounds);
    const area = display.workArea;
    // 横向避让：窗口不越过工作区左右边界；青蛙居中于窗口，因此仍完整可见。
    x = Math.max(area.x, Math.min(x, area.x + area.width - targetW));
    // 顶部避让：卡片向上生长若越界，则连青蛙一起下移。
    if (y < area.y) y = area.y;
  }

  if (bounds.width !== targetW || bounds.height !== targetH || x !== bounds.x || y !== bounds.y) {
    win.setBounds({ x, y, width: targetW, height: targetH }, false);
  }
  isExpanded = expanded;
}

/** 创建主窗口与托盘。 */
function createWindow() {
  win = new BrowserWindow({
    width: IDLE_WIDTH,
    height: IDLE_HEIGHT,
    x: 120,
    y: 120,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    resizable: false,
    hasShadow: false,
    skipTaskbar: false,
    icon: FROG_ICON,
    title: '学习青蛙',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      backgroundThrottling: false,
    },
  });
  win.setTitle('学习青蛙');
  win.loadFile(path.join(__dirname, 'index.html'));
  win.setAlwaysOnTop(true, 'floating');

  // 关闭按钮改为隐藏到托盘，避免误触退出。
  win.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      win.hide();
    }
  });
  win.on('closed', () => {
    win = null;
  });

  tray = new Tray(createTrayIcon());
  tray.setToolTip('学习青蛙 · 考研冲刺伙伴');
  tray.on('click', toggleWindow);
  buildTrayMenu();
}

/* ------------------------------------------------------------------ *
 * IPC 通道（与 renderer.js 一一对应）
 * ------------------------------------------------------------------ */

// 展开/收起气泡
ipcMain.on('resize-window', (_event, expanded) => resizeWindow(Boolean(expanded)));

// 渲染进程手动拖动窗口：接收相对位移
ipcMain.on('drag-move', (_event, dx, dy) => {
  if (!win || win.isDestroyed()) return;
  const bounds = win.getBounds();
  win.setBounds({
    x: Math.round(bounds.x + dx),
    y: Math.round(bounds.y + dy),
    width: bounds.width,
    height: bounds.height,
  }, false);
});

/* ------------------------------------------------------------------ *
 * 应用生命周期
 * ------------------------------------------------------------------ */

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.whenReady().then(createWindow);
  app.on('second-instance', () => {
    if (win && !win.isDestroyed()) {
      win.show();
      win.focus();
    }
  });
}

// 窗口全部关闭时不退出：托盘常驻。
app.on('window-all-closed', () => {
  // 故意留空：靠托盘“退出”菜单结束应用。
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('activate', () => {
  if (win && !win.isDestroyed() && !win.isVisible()) win.show();
});
