'use strict';
// ─────────────────────────────────────────────────────────────
// renderer.js : 화면 쪽 코드 (캘린더 그리기, 할 일 추가/완료/삭제)
// 파일 저장은 직접 하지 않고 window.api.saveData() 로 main.js 에 부탁해요.
// ─────────────────────────────────────────────────────────────

/* ───────── 상태 ───────── */
// data 모양: { "2026-12-21": { todo: ["점심"], done: ["기상"] }, "nodate": { todo: [], done: [] } }
let data = {};
let selected;     // 지금 보고 있는 키: 'YYYY-MM-DD' 또는 'nodate'
let viewYear;     // 캘린더가 보여주는 연/월 (month는 0~11)
let viewMonth;
let lastToday;    // 자정이 지났는지 확인하려고 기억해 두는 "오늘"

/* ───────── 요소 ───────── */
const $ = (id) => document.getElementById(id);
const statusBox = $('status');
const monthLabel = $('monthLabel');
const grid = $('grid');
const detailTitle = $('detailTitle');
const dateInput = $('date');
const nodateBtn = $('nodateBtn');
const titleInput = $('title');
const list1 = $('list1');       // 할 일 목록
const list2 = $('list2');       // 완료 목록
const todoCount = $('todoCount');
const doneCount = $('doneCount');
const doneBtn = $('done');
const autoLaunchEl = $('autoLaunch');
const keepInTrayEl = $('keepInTray');

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const EMPTY_DAY = { todo: [], done: [] };

/* ───────── 날짜 도구 ───────── */
const pad = (n) => String(n).padStart(2, '0');
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function parseKey(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
}

/* ───────── 데이터 접근 ───────── */
const readDay = (key) => data[key] || EMPTY_DAY;               // 읽기용 (없어도 데이터를 만들지 않아요)
const writeDay = (key) => (data[key] ??= { todo: [], done: [] }); // 쓰기용 (없으면 만들어요)
function pruneEmpty(key) {
    const day = data[key];
    if (day && !day.todo.length && !day.done.length) delete data[key];
}

// 화면을 먼저 갱신하고, 저장은 뒤에서 해요. 저장이 실패하면 알려 줘요.
async function commit(key) {
    pruneEmpty(key);
    renderAll();
    try {
        const res = await window.api.saveData(data);
        if (!res || !res.ok) showStatus(`저장하지 못했어요: ${(res && res.error) || '알 수 없는 오류'}`, true);
    } catch (err) {
        showStatus(`저장하지 못했어요: ${err.message}`, true);
    }
}

/* ───────── 알림 메시지 ───────── */
let statusTimer;
function showStatus(message, isError = false) {
    statusBox.textContent = message;
    statusBox.classList.toggle('error', isError);
    statusBox.hidden = false;
    clearTimeout(statusTimer);
    if (!isError) statusTimer = setTimeout(() => { statusBox.hidden = true; }, 4000);
}

/* ───────── 그리기 ───────── */
function renderAll() {
    renderCalendar();
    renderDetail();
}

function renderCalendar() {
    monthLabel.textContent = `${viewYear}년 ${viewMonth + 1}월`;
    grid.replaceChildren();

    const first = new Date(viewYear, viewMonth, 1);
    const start = new Date(viewYear, viewMonth, 1 - first.getDay()); // 첫 주의 일요일
    const today = keyOf(new Date());

    for (let i = 0; i < 42; i++) { // 6주 × 7일
        const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
        const key = keyOf(d);
        const day = readDay(key);

        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'cell';
        cell.dataset.date = key;
        if (d.getMonth() !== viewMonth) cell.classList.add('outside');
        if (key === today) cell.classList.add('today');
        if (key === selected) cell.classList.add('selected');
        if (d.getDay() === 0) cell.classList.add('sun');
        if (d.getDay() === 6) cell.classList.add('sat');
        cell.setAttribute('aria-label', `${d.getMonth() + 1}월 ${d.getDate()}일, 할 일 ${day.todo.length}개, 완료 ${day.done.length}개`);

        const num = document.createElement('span');
        num.className = 'num';
        num.textContent = d.getDate();
        cell.append(num);

        // 캘린더 칸에서 바로 보이는 할 일 (최대 2개)
        for (const text of day.todo.slice(0, 2)) {
            const item = document.createElement('span');
            item.className = 'item';
            item.textContent = text;
            cell.append(item);
        }
        if (day.todo.length > 2) {
            const more = document.createElement('span');
            more.className = 'more';
            more.textContent = `+${day.todo.length - 2}개 더`;
            cell.append(more);
        }
        if (!day.todo.length && day.done.length) {
            const mark = document.createElement('span');
            mark.className = 'donemark';
            mark.textContent = `✓ 완료 ${day.done.length}`;
            cell.append(mark);
        }
        grid.append(cell);
    }
}

function renderDetail() {
    const day = readDay(selected);

    if (selected === 'nodate') {
        detailTitle.textContent = '날짜 없는 할 일';
        dateInput.value = '';
    } else {
        const d = parseKey(selected);
        const isToday = selected === keyOf(new Date());
        detailTitle.textContent = `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEK[d.getDay()]})${isToday ? ' · 오늘' : ''}`;
        dateInput.value = selected;
    }
    nodateBtn.classList.toggle('active', selected === 'nodate');

    renderTodoList(day);
    renderDoneList(day);
}

function makeButton(label, action, index, title) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'icon-btn';
    btn.textContent = label;
    btn.title = title;
    btn.setAttribute('aria-label', title);
    btn.dataset.action = action;
    btn.dataset.index = index;
    return btn;
}

function emptyItem(text) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = text;
    return li;
}

function renderTodoList(day) {
    list1.replaceChildren();
    day.todo.forEach((text, i) => {
        const li = document.createElement('li');
        const label = document.createElement('label');
        const checkbox = document.createElement('input');
        const span = document.createElement('span');

        checkbox.type = 'checkbox';
        checkbox.dataset.index = i;
        span.textContent = text; // innerHTML 대신 textContent → 입력한 글자가 코드로 실행되지 않아요

        label.append(checkbox, span); // 글자를 눌러도 체크돼요
        li.append(label, makeButton('×', 'delete', i, '삭제'));
        list1.append(li);
    });
    if (!day.todo.length) list1.append(emptyItem('할 일이 없어요'));
    todoCount.textContent = day.todo.length;
    updateDoneButton();
}

function renderDoneList(day) {
    list2.replaceChildren();
    day.done.forEach((text, i) => {
        const li = document.createElement('li');
        li.className = 'done';
        const span = document.createElement('span');
        span.className = 'text';
        span.textContent = text;
        li.append(span, makeButton('↩', 'undo', i, '할 일로 되돌리기'), makeButton('×', 'delete', i, '삭제'));
        list2.append(li);
    });
    if (!day.done.length) list2.append(emptyItem('완료한 일이 없어요'));
    doneCount.textContent = day.done.length;
}

function updateDoneButton() {
    doneBtn.disabled = !list1.querySelector('input[type="checkbox"]:checked');
}

/* ───────── 동작 ───────── */
function selectKey(key) {
    selected = key;
    if (key !== 'nodate') { // 선택한 날짜가 있는 달로 캘린더도 이동
        const d = parseKey(key);
        viewYear = d.getFullYear();
        viewMonth = d.getMonth();
    }
    renderAll();
}

function changeMonth(delta) {
    const d = new Date(viewYear, viewMonth + delta, 1);
    viewYear = d.getFullYear();
    viewMonth = d.getMonth();
    renderCalendar();
}

async function addTodo() {
    const title = titleInput.value.trim();
    if (!title) return;
    writeDay(selected).todo.push(title);
    titleInput.value = '';
    titleInput.focus();
    await commit(selected);
}

// 체크한 항목을 todo → done 으로 옮겨요
async function completeChecked() {
    const day = data[selected];
    if (!day) return;

    const checked = new Set(
        [...list1.querySelectorAll('input[type="checkbox"]:checked')].map((cb) => Number(cb.dataset.index))
    );
    if (!checked.size) return;

    const remaining = [];
    day.todo.forEach((text, i) => {
        if (checked.has(i)) day.done.push(text);
        else remaining.push(text);
    });
    day.todo = remaining;
    await commit(selected);
}

// listName: 'todo' 또는 'done'
async function removeItem(listName, index) {
    const day = data[selected];
    if (!day || index < 0 || index >= day[listName].length) return;
    day[listName].splice(index, 1);
    await commit(selected);
}

// 완료 → 다시 할 일로
async function undoItem(index) {
    const day = data[selected];
    if (!day || index < 0 || index >= day.done.length) return;
    const [text] = day.done.splice(index, 1);
    day.todo.push(text);
    await commit(selected);
}

/* ───────── 이벤트 연결 ───────── */
function bindEvents() {
    $('add').addEventListener('click', addTodo);
    // 한글 입력 중 Enter(글자 확정)가 "추가"로 처리되지 않도록 isComposing 확인
    titleInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) addTodo();
    });

    doneBtn.addEventListener('click', completeChecked);
    list1.addEventListener('change', updateDoneButton);
    list1.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action]');
        if (btn) removeItem('todo', Number(btn.dataset.index));
    });
    list2.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        const index = Number(btn.dataset.index);
        if (btn.dataset.action === 'undo') undoItem(index);
        else removeItem('done', index);
    });

    grid.addEventListener('click', (e) => {
        const cell = e.target.closest('.cell');
        if (cell) selectKey(cell.dataset.date);
    });
    $('prevMonth').addEventListener('click', () => changeMonth(-1));
    $('nextMonth').addEventListener('click', () => changeMonth(1));
    $('todayBtn').addEventListener('click', () => selectKey(keyOf(new Date())));
    dateInput.addEventListener('change', () => selectKey(dateInput.value || 'nodate'));
    nodateBtn.addEventListener('click', () => selectKey(selected === 'nodate' ? keyOf(new Date()) : 'nodate'));
    statusBox.addEventListener('click', () => { statusBox.hidden = true; });

    // 계속 켜 두는 앱이라, 자정이 지난 뒤 창을 다시 열면 "오늘" 표시를 갱신해요
    window.addEventListener('focus', () => {
        const today = keyOf(new Date());
        if (today === lastToday) return;
        const wasToday = selected === lastToday;
        lastToday = today;
        if (wasToday) selectKey(today);
        else renderCalendar();
    });
}

/* ───────── 상시 실행 설정 ───────── */
function applySettings(s) {
    autoLaunchEl.checked = !!s.autoLaunch;
    keepInTrayEl.checked = !!s.keepInTray;
}

async function initSettings() {
    applySettings(await window.api.getSettings());
    autoLaunchEl.addEventListener('change', () => window.api.setSettings({ autoLaunch: autoLaunchEl.checked }));
    keepInTrayEl.addEventListener('change', () => window.api.setSettings({ keepInTray: keepInTrayEl.checked }));
    window.api.onSettingsChanged(applySettings); // 트레이 메뉴에서 바꿔도 체크박스가 따라와요
}

/* ───────── 시작 ───────── */
async function init() {
    const now = new Date();
    selected = keyOf(now);
    lastToday = selected;
    viewYear = now.getFullYear();
    viewMonth = now.getMonth();

    bindEvents();
    renderAll();

    try {
        const res = await window.api.loadData();
        data = res.data || {};
        if (res.error) showStatus(res.error, true);
        else if (res.warning) showStatus(res.warning, true);
    } catch (err) {
        showStatus(`데이터를 불러오지 못했어요: ${err.message}`, true);
    }
    renderAll();

    try {
        await initSettings();
    } catch (err) {
        showStatus(`설정을 불러오지 못했어요: ${err.message}`, true);
    }
}

init();
