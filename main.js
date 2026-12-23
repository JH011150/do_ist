'use strict';
// ─────────────────────────────────────────────────────────────
// main.js : "시스템 쪽" 코드 (파일 저장, 트레이, 자동 시작, 창 관리)
// 화면(document)을 만지는 코드는 renderer.js 에 있어요.
// ─────────────────────────────────────────────────────────────
const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const ICON_PATH = path.join(__dirname, 'icon.png');
const START_HIDDEN = process.argv.includes('--hidden'); // 컴퓨터 시작 시 자동 실행되면 창 없이 트레이로만 시작

/* ───────── 파일 경로 ───────── */
// 개발 중(npm start) : 프로젝트 폴더의 todolist.json
// 설치형으로 빌드한 뒤 : AppData (설치 폴더는 읽기 전용이라 저장이 안 되기 때문)
const dataFile = () => path.join(app.isPackaged ? app.getPath('userData') : __dirname, 'todolist.json');
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

/* ───────── JSON 읽기/쓰기 ───────── */
function writeJson(file, obj) {
    const text = JSON.stringify(obj, null, 2);
    const tmp = file + '.tmp';
    fs.mkdirSync(path.dirname(file), { recursive: true });
    try {
        // 임시 파일에 먼저 쓰고 바꿔치기 → 저장 도중 꺼져도 원본이 깨지지 않아요
        fs.writeFileSync(tmp, text, 'utf-8');
        fs.renameSync(tmp, file);
    } catch {
        // 파일을 다른 프로그램이 잡고 있어 rename이 실패하는 경우를 대비한 방법
        fs.writeFileSync(file, text, 'utf-8');
        try { fs.unlinkSync(tmp); } catch { /* 없으면 그만 */ }
    }
}

// 데이터 모양 검사: { "2026-12-21": { todo: ["..."], done: ["..."] }, "nodate": {...} }
// 모양이 다른 것은 버리되, 버린 게 있으면 lost=true 로 알려 줘요.
const KEY_RE = /^(\d{4}-\d{2}-\d{2}|nodate)$/;
function sanitize(raw) {
    const data = {};
    let lost = false;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { data, lost: true };

    const cleanList = (arr) => {
        if (arr === undefined) return [];
        if (!Array.isArray(arr)) { lost = true; return []; }
        const strings = arr.filter((x) => typeof x === 'string');
        if (strings.length !== arr.length) lost = true;
        return strings;
    };

    for (const [key, day] of Object.entries(raw)) {
        if (!KEY_RE.test(key) || !day || typeof day !== 'object' || Array.isArray(day)) {
            lost = true;
            continue;
        }
        const entry = { todo: cleanList(day.todo), done: cleanList(day.done) };
        if (entry.todo.length || entry.done.length) data[key] = entry; // 빈 날짜는 저장하지 않아요
    }
    return { data, lost };
}

function backupDataFile(reason) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dest = path.join(path.dirname(dataFile()), `todolist.${reason}-${stamp}.json`);
    fs.copyFileSync(dataFile(), dest);
    return dest;
}

// 파일을 못 읽은 상태에서 저장하면 기존 내용을 덮어써 버리니까, 그럴 땐 저장을 막아요.
let saveBlocked = null;

function loadData() {
    saveBlocked = null;
    let text;
    try {
        text = fs.readFileSync(dataFile(), 'utf-8');
    } catch (err) {
        if (err.code === 'ENOENT') return { data: {} }; // 첫 실행: 파일이 아직 없는 게 정상
        saveBlocked = `데이터 파일을 읽지 못해서 저장을 막았어요. (${err.message})`;
        return { data: {}, error: saveBlocked };
    }
    if (!text.trim()) return { data: {} };

    let raw;
    try {
        raw = JSON.parse(text.replace(/^\uFEFF/, '')); // 메모장이 붙이는 BOM 제거
    } catch (err) {
        let msg = `todolist.json 형식이 올바르지 않아요. (${err.message}) `;
        try {
            msg += `원본은 ${path.basename(backupDataFile('broken'))} 로 복사해 뒀고, 빈 상태로 시작해요.`;
        } catch {
            saveBlocked = msg + '백업도 실패해서 저장을 막았어요.';
            return { data: {}, error: saveBlocked };
        }
        return { data: {}, warning: msg };
    }

    const { data, lost } = sanitize(raw);
    if (!lost) return { data };
    try {
        const name = path.basename(backupDataFile('old'));
        return { data, warning: `현재 형식과 다른 항목은 가져오지 않았어요. 원본은 ${name} 로 복사해 뒀어요.` };
    } catch {
        saveBlocked = '일부 항목이 현재 형식과 달라 백업을 시도했지만 실패해서 저장을 막았어요.';
        return { data, error: saveBlocked };
    }
}

function saveData(raw) {
    if (saveBlocked) return { ok: false, error: saveBlocked };
    try {
        writeJson(dataFile(), sanitize(raw).data);
        return { ok: true };
    } catch (err) {
        return { ok: false, error: err.message };
    }
}

/* ───────── 설정 (상시 실행 on/off) ───────── */
const DEFAULT_SETTINGS = {
    autoLaunch: false, // 컴퓨터를 켤 때 자동 실행
    keepInTray: true,  // 창을 닫아도 종료하지 않고 트레이에 상주
};
let settings = { ...DEFAULT_SETTINGS };

function loadSettings() {
    try {
        const saved = JSON.parse(fs.readFileSync(settingsFile(), 'utf-8'));
        for (const key of Object.keys(DEFAULT_SETTINGS)) {
            if (typeof saved[key] === 'boolean') settings[key] = saved[key];
        }
    } catch { /* 파일이 없거나 깨졌으면 기본값 사용 */ }
}

function applyAutoLaunch() {
    if (process.platform === 'win32') {
        app.setLoginItemSettings({
            openAtLogin: settings.autoLaunch,
            path: process.execPath,
            // 개발 중에는 electron.exe 뒤에 프로젝트 경로를 같이 줘야 우리 앱이 실행돼요
            args: app.isPackaged ? ['--hidden'] : [app.getAppPath(), '--hidden'],
        });
    } else if (process.platform === 'darwin') {
        app.setLoginItemSettings({ openAtLogin: settings.autoLaunch });
    }
}

function updateSettings(patch) {
    for (const key of Object.keys(DEFAULT_SETTINGS)) {
        if (typeof patch?.[key] === 'boolean') settings[key] = patch[key];
    }
    try { writeJson(settingsFile(), settings); } catch (err) { console.error('설정 저장 실패:', err.message); }
    applyAutoLaunch();
    rebuildTrayMenu();
    if (win && !win.isDestroyed()) win.webContents.send('settings:changed', settings);
    return settings;
}

/* ───────── 창 ───────── */
let win = null;
let tray = null;
let isQuitting = false;

function createWindow(show) {
    win = new BrowserWindow({
        width: 1000,
        height: 700,
        minWidth: 820,
        minHeight: 560,
        show: false, // 준비가 끝난 뒤에 보여줘야 깜빡이지 않아요
        title: '할 일 & 캘린더',
        icon: ICON_PATH,
        autoHideMenuBar: true, // Alt 키를 누르면 메뉴가 보여요 (Ctrl+Shift+I 개발자 도구도 그대로 써요)
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
        },
    });

    win.loadFile('index.html');
    win.once('ready-to-show', () => { if (show) win.show(); });

    // X 버튼: 상주 모드면 종료하지 않고 숨기기만 해요
    win.on('close', (event) => {
        if (!isQuitting && settings.keepInTray) {
            event.preventDefault();
            win.hide();
        }
    });
    win.on('session-end', () => { isQuitting = true; }); // 윈도우 종료/재부팅을 막지 않도록
    win.on('closed', () => { win = null; });
}

function showWindow() {
    if (!win || win.isDestroyed()) {
        createWindow(true);
        return;
    }
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
}

/* ───────── 트레이 ───────── */
function createTray() {
    const image = nativeImage.createFromPath(ICON_PATH).resize({ width: 16, height: 16 });
    tray = new Tray(image);
    tray.setToolTip('할 일 & 캘린더');
    tray.on('click', showWindow);
    rebuildTrayMenu();
}

function rebuildTrayMenu() {
    if (!tray) return;
    tray.setContextMenu(Menu.buildFromTemplate([
        { label: '열기', click: showWindow },
        { type: 'separator' },
        {
            label: '컴퓨터 시작 시 자동 실행',
            type: 'checkbox',
            checked: settings.autoLaunch,
            click: (item) => updateSettings({ autoLaunch: item.checked }),
        },
        {
            label: '창을 닫아도 계속 실행 (트레이)',
            type: 'checkbox',
            checked: settings.keepInTray,
            click: (item) => updateSettings({ keepInTray: item.checked }),
        },
        { type: 'separator' },
        { label: '완전히 종료', click: () => { isQuitting = true; app.quit(); } },
    ]));
}

/* ───────── 화면(renderer)과 주고받는 통로 ───────── */
function registerIpc() {
    ipcMain.handle('data:load', () => loadData());
    ipcMain.handle('data:save', (_event, data) => saveData(data));
    ipcMain.handle('settings:get', () => settings);
    ipcMain.handle('settings:set', (_event, patch) => updateSettings(patch));
}

/* ───────── 시작 ───────── */
if (!app.requestSingleInstanceLock()) {
    app.quit(); // 이미 실행 중이면 두 번째는 바로 종료 (첫 번째 창을 보여줘요)
} else {
    app.on('second-instance', showWindow);
    app.on('before-quit', () => { isQuitting = true; });
    app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
    app.on('activate', showWindow);

    app.whenReady().then(() => {
        loadSettings();
        registerIpc();
        applyAutoLaunch();
        createTray();
        createWindow(!START_HIDDEN);
    });
}
