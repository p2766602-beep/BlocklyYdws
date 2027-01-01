// 2027-01-01：自訂測資（比照全國賽官網「自訂範例測資」＋嘉義市 bDesigner「新增輸入與輸出」）。
// 學生自己出測資試跑程式，不影響系統評分、上傳成績，也不算載入過範例。
// 依「課程代碼＋題號」分開存在這台瀏覽器的 localStorage，上限 20 筆。
// 這個檔案 BlocklyYdws 與 blockly-lab 共用同一份，改動時兩邊要一起改。

const STORAGE_PREFIX = 'ydws-custom-tests-v1::';
const MAX_CASES = 20;

let deps = null;
let modal = null;
let body = null;
let openButton = null;
let editingIndex = -1; // -1＝沒有在編輯；cases.length＝新增中
let lastResults = new Map(); // key: 'ex-0' / 'c-3' → {passed, actual, error, hasExpected}
let running = false;

function storageKey() {
  const { courseGroup, task } = deps.getCurrent();
  if (!courseGroup || !task) return '';
  return `${STORAGE_PREFIX}${courseGroup.id}::${task.id}`;
}

function loadCases() {
  const key = storageKey();
  if (!key) return [];
  try {
    const list = JSON.parse(window.localStorage.getItem(key) || '[]');
    return Array.isArray(list)
      ? list.filter((c) => c && typeof c.input === 'string').map((c) => ({ input: c.input, expected: String(c.expected ?? '') }))
      : [];
  } catch {
    return [];
  }
}

function saveCases(cases) {
  const key = storageKey();
  if (!key) return;
  try {
    if (cases.length === 0) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(cases.slice(0, MAX_CASES)));
    }
  } catch {
    // localStorage 不可用時只是不保存，不影響試跑
  }
}

export function clearAllCustomTests() {
  try {
    const keys = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) keys.push(k);
    }
    keys.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // 忽略
  }
  lastResults = new Map();
  if (modal?.classList.contains('active')) render();
}

function getOfficialExamples() {
  const { task } = deps.getCurrent();
  if (!task) return [];
  return deps.getExamples(task)
    .map((ex) => ({
      input: String(ex.input ?? '').trim() === '無輸入' ? '' : String(ex.input ?? ''),
      expected: String(ex.output ?? ex.expectedOutput ?? ''),
    }))
    .filter((ex) => ex.input || ex.expected);
}

const esc = (s) => deps.escapeHtml(String(s ?? ''));

function renderResult(key) {
  const r = lastResults.get(key);
  if (!r) return '';
  let badge;
  if (r.error) badge = '<span class="assessment-badge failed">執行錯誤</span>';
  else if (!r.hasExpected) badge = '<span class="assessment-badge ct-badge-info">已執行</span>';
  else if (r.passed) badge = '<span class="assessment-badge passed">通過</span>';
  else badge = '<span class="assessment-badge failed">未通過</span>';
  const err = r.error ? `<div class="assessment-error">${esc(r.error)}</div>` : '';
  return `
    <div class="ct-result">
      ${badge}
      <div class="ct-result-output"><span class="ct-label">程式輸出</span><pre class="assessment-pre">${esc(r.actual) || '（沒有輸出）'}</pre>${err}</div>
    </div>`;
}

function renderCaseCard({ key, title, input, expected, readOnly, index }) {
  const actions = readOnly
    ? `<button type="button" class="small-button success-small" data-ct-action="run" data-ct-key="${key}">執行</button>`
    : `<button type="button" class="small-button success-small" data-ct-action="run" data-ct-key="${key}">執行</button>
       <button type="button" class="small-button" data-ct-action="edit" data-ct-index="${index}">修改</button>
       <button type="button" class="small-button warning-small" data-ct-action="delete" data-ct-index="${index}">刪除</button>`;
  return `
    <div class="ct-card${readOnly ? ' ct-card-official' : ''}">
      <div class="ct-card-head"><strong>${esc(title)}</strong><div class="ct-card-actions">${actions}</div></div>
      <div class="ct-io">
        <div><span class="ct-label">輸入</span><pre class="assessment-pre">${esc(input) || '（沒有輸入）'}</pre></div>
        <div><span class="ct-label">預期輸出</span><pre class="assessment-pre">${expected.trim() ? esc(expected) : '（未填，只看程式輸出）'}</pre></div>
      </div>
      ${renderResult(key)}
    </div>`;
}

function renderEditor(cases) {
  const isNew = editingIndex === cases.length;
  const current = isNew ? { input: '', expected: '' } : cases[editingIndex];
  return `
    <div class="ct-card ct-editor">
      <div class="ct-card-head"><strong>${isNew ? '新增自訂測資' : `修改自訂測資 ${editingIndex + 1}`}</strong></div>
      <div class="ct-io">
        <label><span class="ct-label">輸入（可多行；多個值用空白或換行隔開）</span>
          <textarea id="ctInput" rows="4" spellcheck="false">${esc(current.input)}</textarea></label>
        <label><span class="ct-label">預期輸出（可不填）</span>
          <textarea id="ctExpected" rows="4" spellcheck="false">${esc(current.expected)}</textarea></label>
      </div>
      <div class="ct-editor-actions">
        <button type="button" class="small-button success-small" data-ct-action="save">儲存</button>
        <button type="button" class="small-button" data-ct-action="cancel">取消</button>
        <span id="ctEditorMsg" class="ct-editor-msg"></span>
      </div>
    </div>`;
}

function render() {
  const { task } = deps.getCurrent();
  if (!task) {
    body.innerHTML = '<p>請先載入程式解題課程。</p>';
    return;
  }
  const examples = getOfficialExamples();
  const cases = loadCases();
  const canAdd = cases.length < MAX_CASES && editingIndex === -1;

  const exHtml = examples.length
    ? examples.map((ex, i) => renderCaseCard({ key: `ex-${i}`, title: `題目範例 ${i + 1}`, input: ex.input, expected: ex.expected, readOnly: true })).join('')
    : '<p class="assessment-note">這題沒有題目範例。</p>';

  const caseHtml = cases.map((c, i) => (i === editingIndex
    ? renderEditor(cases)
    : renderCaseCard({ key: `c-${i}`, title: `自訂測資 ${i + 1}`, input: c.input, expected: c.expected, readOnly: false, index: i })
  )).join('');

  const editorNew = editingIndex === cases.length ? renderEditor(cases) : '';
  const emptyNote = cases.length === 0 && editingIndex === -1
    ? '<p class="assessment-note">還沒有自訂測資。按「新增自訂測資」自己出一組輸入試試看。</p>'
    : '';
  const limitNote = cases.length >= MAX_CASES
    ? `<p class="assessment-note">自訂測資已達上限 ${MAX_CASES} 筆，請先刪除不需要的測資。</p>`
    : '';

  body.innerHTML = `
    <p class="assessment-note">自訂測資只是讓你自己試跑，<strong>不會</strong>影響系統評分與上傳成績。比對方式和系統評分相同（忽略多餘空白與換行${deps.isSayOnly() ? '，只比對「說出」積木的內容' : ''}）。測資存在這台電腦的瀏覽器裡，每一題分開保存。</p>
    <div class="ct-toolbar">
      <button type="button" class="success-button" data-ct-action="run-all" ${running ? 'disabled' : ''}>全部執行</button>
      <button type="button" class="secondary-button" data-ct-action="add" ${canAdd ? '' : 'disabled'}>➕ 新增自訂測資</button>
      <span class="ct-summary">${renderSummary(examples.length, cases)}</span>
    </div>
    <section class="modal-section"><h3>題目範例（不能修改）</h3>${exHtml}</section>
    <section class="modal-section"><h3>自訂測資（${cases.length} / ${MAX_CASES}）</h3>${emptyNote}${caseHtml}${editorNew}${limitNote}</section>`;

  if (editingIndex !== -1) body.querySelector('#ctInput')?.focus();
}

function renderSummary(exampleCount, cases) {
  const keys = [...Array(exampleCount).keys()].map((i) => `ex-${i}`).concat(cases.map((_, i) => `c-${i}`));
  const judged = keys.map((k) => lastResults.get(k)).filter((r) => r && (r.hasExpected || r.error));
  if (judged.length === 0) return '';
  const passed = judged.filter((r) => r.passed).length;
  return `已比對 ${judged.length} 筆，通過 ${passed} 筆`;
}

async function runOne(key) {
  const examples = getOfficialExamples();
  const cases = loadCases();
  let item = null;
  if (key.startsWith('ex-')) item = examples[Number(key.slice(3))];
  else if (key.startsWith('c-')) item = cases[Number(key.slice(2))];
  if (!item) return;

  const result = await deps.runCase(item.input);
  const hasExpected = item.expected.trim() !== '';
  lastResults.set(key, {
    actual: result.actual,
    error: result.error || '',
    hasExpected,
    passed: !result.error && hasExpected && deps.normalize(result.actual) === deps.normalize(item.expected),
  });
}

async function runKeys(keys) {
  if (running) return;
  if (deps.isRunning()) {
    body.querySelector('.ct-summary').textContent = '程式仍在執行中，請先按「中止程式」。';
    return;
  }
  running = true;
  render();
  try {
    for (const key of keys) {
      await runOne(key);
      render();
    }
  } finally {
    running = false;
    render();
  }
}

function handleClick(event) {
  const btn = event.target.closest('[data-ct-action]');
  if (!btn || btn.disabled) return;
  const action = btn.dataset.ctAction;
  const cases = loadCases();

  if (action === 'add') {
    editingIndex = cases.length;
    render();
  } else if (action === 'edit') {
    editingIndex = Number(btn.dataset.ctIndex);
    render();
  } else if (action === 'cancel') {
    editingIndex = -1;
    render();
  } else if (action === 'save') {
    const input = body.querySelector('#ctInput').value.replace(/\r\n?/g, '\n');
    const expected = body.querySelector('#ctExpected').value.replace(/\r\n?/g, '\n');
    if (!input.trim() && !expected.trim()) {
      body.querySelector('#ctEditorMsg').textContent = '輸入和預期輸出至少要填一個。';
      return;
    }
    const isNew = editingIndex === cases.length;
    if (isNew) {
      if (cases.length >= MAX_CASES) return;
      cases.push({ input, expected });
    } else {
      cases[editingIndex] = { input, expected };
      lastResults.delete(`c-${editingIndex}`);
    }
    saveCases(cases);
    editingIndex = -1;
    render();
  } else if (action === 'delete') {
    const index = Number(btn.dataset.ctIndex);
    cases.splice(index, 1);
    saveCases(cases);
    // 刪除後後面的編號往前移，結果也跟著移
    const next = new Map();
    lastResults.forEach((v, k) => {
      if (!k.startsWith('c-')) { next.set(k, v); return; }
      const i = Number(k.slice(2));
      if (i < index) next.set(k, v);
      else if (i > index) next.set(`c-${i - 1}`, v);
    });
    lastResults = next;
    if (editingIndex > index) editingIndex -= 1;
    else if (editingIndex === index) editingIndex = -1;
    render();
  } else if (action === 'run') {
    runKeys([btn.dataset.ctKey]);
  } else if (action === 'run-all') {
    const keys = getOfficialExamples().map((_, i) => `ex-${i}`).concat(cases.map((_, i) => `c-${i}`));
    runKeys(keys);
  }
}

export function openCustomTests() {
  if (!modal) return;
  editingIndex = -1;
  lastResults = new Map();
  render();
  modal.classList.add('active');
  modal.setAttribute('aria-hidden', 'false');
}

export function closeCustomTests() {
  if (!modal) return;
  modal.classList.remove('active');
  modal.setAttribute('aria-hidden', 'true');
}

export function updateCustomTestButton() {
  if (!openButton || !deps) return;
  const { task } = deps.getCurrent();
  // 執行中時視窗自己會擋；按鈕只看有沒有載入解題題目
  const ok = Boolean(task && deps.isProgrammingTask());
  openButton.disabled = !ok;
  openButton.title = ok ? '自己出測資試跑程式，不影響系統評分與上傳成績。' : '請先載入程式解題課程。';
}

/**
 * deps:
 *  getCurrent() → { courseGroup, task }
 *  isProgrammingTask() → boolean
 *  isRunning() → boolean
 *  isSayOnly() → boolean（requiresGreenFlag：只比對「說出」）
 *  runCase(inputText) → Promise<{ actual, error }>
 *  normalize(text) → string（與系統評分相同的比對正規化）
 *  escapeHtml(text) → string
 *  getExamples(task) → [{ input, output }]
 */
export function initCustomTests(options) {
  deps = options;
  modal = document.getElementById('customTestModal');
  body = document.getElementById('customTestBody');
  openButton = document.getElementById('btnCustomTests');
  if (!modal || !body) return;

  openButton?.addEventListener('click', openCustomTests);
  document.getElementById('btnCloseCustomTests')?.addEventListener('click', closeCustomTests);
  body.addEventListener('click', handleClick);
  modal.addEventListener('click', (event) => {
    if (event.target === modal) closeCustomTests();
  });
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeCustomTests();
  });
  updateCustomTestButton();
}
