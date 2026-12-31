const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const LOC_LABEL = { chilled: '冷藏', frozen: '冷冻', ambient: '常温' };
const FALLBACK_SPICE_PROMPT = 'Recognize all seasoning bottles, jars, spice shakers and packets in my photo. Output ONLY a strict JSON array with no markdown. Each item: {"name":"seasoning name in Chinese or English"}';
const DEFAULT_SHELF = { chilled: 4, frozen: 30, ambient: 14 };
const TAB_LABEL = { fridge: 'Fridge', spices: 'Spices', recipes: 'Recipes' };
const FALLBACK_PROMPT = 'Recognize the food ingredients from my photo. Output ONLY a strict JSON array with no markdown and no extra words. Each item has ONLY: name (Chinese or English food name), quantity (number), unit (like g, kg, ml, L, pcs, bag), location (one of chilled, frozen, ambient), shelf_days (integer days until expiry from today, estimate if unsure). Example: [{"name":"猪肉","quantity":500,"unit":"g","location":"chilled","shelf_days":4}]';

const defaultManual = () => ({ name: '', loc: 'chilled', days: 4, qty: '1', unit: '', autoDays: false, autoUnit: false });
const S = { user: false, tab: 'fridge', filter: 'all', data: null, loading: false, genBusy: false, sheet: null, importPreview: null, pasteText: '', manual: defaultManual(), catalog: [], prompt: FALLBACK_PROMPT, spicePasteText: '', spicePreview: null, spicePrompt: '', openDoor: null, kitchenView: 'all', fridgeIntroDone: false };

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 1800);
}

async function api(path, method = 'GET', body) {
  const opts = { method, headers: {} };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const r = await fetch(path, opts);
  let j = {};
  try { j = await r.json(); } catch {}
  if (r.status === 401 && path !== '/api/login') {
    S.user = false;
    S.data = null;
    closeSheet();
    render();
    throw new Error('登录失效');
  }
  if (!r.ok) throw new Error(j.error || '请求失败');
  return j;
}

function fmtQty(q) {
  return Number.isInteger(q) ? String(q) : String(Math.round(q * 10) / 10);
}
function installHint() {
  if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone) return '';
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua)) return '<div class="install-hint">Safari 分享 → 添加到主屏幕</div>';
  if (/Android/.test(ua)) return '<div class="install-hint">Edge ≡ → 安装应用</div>';
  return '';
}
function xhsUrl(q) {
  return 'https://www.xiaohongshu.com/search_result?keyword=' + encodeURIComponent(q || '');
}

function render() {
  const app = $('#app');
  if (!S.user) {
    app.innerHTML = `<div class="login-wrap">
      <div class="login-title">Kitchen</div>
      <input id="pwd" type="password" autocomplete="current-password" placeholder="密码" autofocus>
      <button class="primary-btn" data-act="login">进入</button>
      <div class="err" id="login-err"></div>
    </div>`;
    const inp = $('#pwd');
    if (inp) inp.addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); });
    return;
  }
  const topRight = S.tab === 'fridge' ? `<button class="link-btn" style="font-size:24px;font-weight:300;line-height:1" data-act="add-item">+</button>`
    : S.tab === 'spices' ? `<button class="link-btn" style="font-size:24px;font-weight:300;line-height:1" data-act="add-spice">+</button>`
    : `<button class="link-btn" data-act="gen-recipes" ${S.genBusy ? 'class="busy"' : ''}>${S.genBusy ? '…' : '生成'}</button>
       <button class="link-btn" style="font-size:24px;font-weight:300;line-height:1" data-act="add-recipe">+</button>`;
  let body = '';
  if (!S.data) body = `<div class="empty">…</div>`;
  else if (S.tab === 'fridge') body = renderFridge();
  else if (S.tab === 'spices') body = renderSpices();
  else body = renderRecipes();
  app.innerHTML = `<div class="page">
    <div class="topbar"><div class="brand">${TAB_LABEL[S.tab]}</div><div class="top-actions">${topRight}</div></div>
    ${body}
    ${installHint()}
  </div>
  <nav class="nav"><div class="nav-inner">
    ${['fridge', 'spices', 'recipes'].map(t => `<button class="${S.tab === t ? 'active' : ''}" data-act="tab" data-tab="${t}">${TAB_LABEL[t]}</button>`).join('')}
  </div></nav>`;
}

function kCross(a, b) { return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]; }
function kMat(O, U, V) {
  const N = kCross(U, V);
  const m = [U[0],U[1],U[2],0, V[0],V[1],V[2],0, N[0],N[1],N[2],0, O[0],O[1],O[2],1];
  return 'matrix3d(' + m.map(n => Math.round(n * 10000) / 10000).join(',') + ')';
}
function kFace(O, U, V, w, h, cls, inner, act, v) {
  const data = act ? ' data-act="' + act + '" data-v="' + (v || '') + '"' : '';
  return '<div class="kf-face ' + cls + '" style="width:' + w + 'px;height:' + h + 'px;transform:' + kMat(O, U, V) + '"' + data + '>' + (inner || '') + '</div>';
}
function kBox(x, y, z, w, h, d, mat, o = {}) {
  const cls = 'kf-mat-' + mat;
  const act = o.act || '', v = o.v || '';
  return [
    kFace([x, y, z+d], [1,0,0], [0,1,0], w, h, cls + ' f-front', o.frontHtml || '', act, v),
    kFace([x+w, y, z], [-1,0,0], [0,1,0], w, h, cls + ' f-back', '', act, v),
    kFace([x, y, z], [0,0,1], [0,1,0], d, h, cls + ' f-left', '', act, v),
    kFace([x+w, y, z+d], [0,0,-1], [0,1,0], d, h, cls + ' f-right', '', act, v),
    kFace([x, y, z], [1,0,0], [0,0,1], w, d, cls + ' f-top', o.topHtml || '', act, v),
    kFace([x, y+h, z+d], [1,0,0], [0,0,-1], w, d, cls + ' f-bottom', '', act, v)
  ].join('');
}
function kitchenOverviewHtml(frozen, chilled, ambient, intro) {
  const fMin = frozen.length ? Math.min(...frozen.map(i => i.days_left)) : null;
  const cMin = chilled.length ? Math.min(...chilled.map(i => i.days_left)) : null;
  const out = [];
  out.push(kFace([-120, -335, -6], [1,0,0], [0,1,0], 560, 336, 'kf-wall'));
  out.push(kFace([-120, 0.5, -40], [1,0,0], [0,0,1], 560, 460, 'kf-floor'));
  out.push(kBox(-58, -272, 0, 58, 272, 54, 'white'));
  out.push(kBox(-50, -228, 54, 42, 56, 2, 'steel'));
  out.push(kBox(-44, -216, 56, 30, 38, 1, 'dark'));
  for (let i = 0; i < 4; i++) out.push(kBox(-6, -250 + i * 28, 0, 30, 2, 26, 'grey'));
  for (let i = 0; i < 4; i++) out.push(kBox(2 + i * 64, -108, 1, 61, 106, 50, 'white'));
  out.push(kBox(-4, -116, -2, 270, 7, 60, 'dark'));
  out.push(kFace([24, -184, -3], [1,0,0], [0,1,0], 234, 67, 'kf-backsplash'));
  for (let i = 0; i < 5; i++) out.push(kBox(26 + i * 47, -250, 0, 45, 65, 30, 'white'));
  out.push(kBox(30, -117.2, 10, 54, 1.2, 36, 'glass'));
  out.push(kBox(144, -117.2, 10, 52, 1.2, 36, 'sink'));
  out.push(kBox(168, -140, 6, 4, 23, 4, 'steel'));
  out.push(kBox(164, -140, 6, 12, 4, 4, 'steel'));
  out.push(kBox(260, -108, 57, 56, 106, 92, 'white'));
  out.push(kBox(258, -116, 57, 60, 7, 96, 'dark'));
  out.push(kBox(276, -156, 76, 28, 40, 28, 'white'));
  out.push(kBox(282, -140, 104, 16, 12, 1, 'grey'));
  out.push(kBox(330, -238, 0, 78, 238, 62, 'steel'));
  const fIn = '<div class="kf-door-txt"><span>冷冻</span><b>' + frozen.length + '</b>' + (fMin !== null && fMin <= 3 ? '<i class="warm">' + fMin + 'd</i>' : '') + '</div>';
  const cIn = '<div class="kf-door-txt"><span>冷藏</span><b>' + chilled.length + '</b>' + (cMin !== null && cMin <= 3 ? '<i class="warm">' + cMin + 'd</i>' : '') + '</div>';
  out.push(kBox(333, -236, 62, 72, 80, 3, 'fridgefront', { frontHtml: fIn, act: 'kv', v: 'fridge' }));
  out.push(kBox(333, -151, 62, 72, 148, 3, 'fridgefront', { frontHtml: cIn, act: 'kv', v: 'fridge' }));
  out.push(kBox(397, -224, 65, 3, 52, 3, 'dark', { act: 'kv', v: 'fridge' }));
  out.push(kBox(397, -142, 65, 3, 88, 3, 'dark', { act: 'kv', v: 'fridge' }));
  out.push(kBox(422, -190, 0, 44, 190, 40, 'grey'));
  for (let i = 1; i <= 3; i++) out.push(kBox(424, -190 + i * 44, 40, 40, 3, 26, 'white'));
  out.push(kBox(152, -96, 190, 216, 96, 96, 'island', { act: 'kv', v: 'island' }));
  out.push(kBox(146, -104, 184, 228, 8, 108, 'islandtop', { topHtml: '<div class="kf-island-tag">台面 · ' + ambient.length + '</div>', frontHtml: '<div class="kf-island-front">常温 ' + ambient.length + '</div>', act: 'kv', v: 'island' }));
  for (const lx of [196, 308]) {
    out.push(kFace([lx, -376, 238], [0,0,1], [0,1,0], 1, 122, 'kf-cord'));
    out.push(kFace([lx - 16, -260, 239], [1,0,0], [0,1,0], 32, 24, 'kf-shade'));
  }
  return '<div class="kitchen-viewport"><div class="kitchen-world' + (intro ? ' kitchen-cam-intro' : '') + '">' + out.join('') + '</div></div>' +
    '<div class="k-foot-hint"><button class="muted" data-act="kv" data-v="fridge">冰箱 ' + (frozen.length + chilled.length) + '</button><span class="muted">·</span><button class="muted" data-act="kv" data-v="island">台面 ' + ambient.length + '</button></div>';
}
function fridgeCompItems(arr) {
  if (!arr.length) return '<div class="comp-empty">空</div>';
  return arr.map(i => '<div class="comp-item" data-act="edit-item" data-id="' + i.id + '"><div class="ci-name">' + esc(i.name_zh || i.name_en) + '</div><div class="ci-right"><span class="ci-days ' + (i.days_left <= 3 ? 'warm' : '') + '">' + i.days_left + 'd</span></div></div>').join('');
}
function fridgeDoorHtml(loc, label, arr, heightClass) {
  const minD = arr.length ? Math.min(...arr.map(i => i.days_left)) : null;
  return '<div class="compartment ' + heightClass + '"><div class="comp-in"><div class="comp-bar"><span>' + label + '</span><button data-act="fridge-door" data-loc="' + loc + '">关上</button></div>' + fridgeCompItems(arr) + '</div><div class="door ' + (S.openDoor === loc ? 'open' : '') + '" data-act="fridge-door" data-loc="' + loc + '" role="button" aria-label="' + label + '"><div class="door-front"><div class="door-top"><span class="door-label">' + label + '</span>' + (minD !== null ? '<span class="door-min ' + (minD <= 3 ? 'warm' : '') + '">' + minD + 'd</span>' : '') + '</div><div class="door-num">' + arr.length + '</div><div class="door-handle"></div></div><div class="door-back"><div class="door-rack"></div><div class="door-rack"></div><div class="door-rack"></div></div></div></div>';
}
function renderFridge() {
  const all = S.data.items || [];
  const expCount = all.filter(i => i.days_left <= 3).length;
  const frozen = all.filter(i => i.location === 'frozen');
  const chilled = all.filter(i => i.location === 'chilled');
  const ambient = all.filter(i => i.location === 'ambient');
  const intro = !S.fridgeIntroDone;
  S.fridgeIntroDone = true;
  const kv = S.kitchenView || 'all';
  const tabs = '<div class="k-tabs"><button class="' + (kv === 'all' ? 'active' : '') + '" data-act="kv" data-v="all">全景</button><button class="' + (kv === 'fridge' ? 'active' : '') + '" data-act="kv" data-v="fridge">冰箱</button><button class="' + (kv === 'island' ? 'active' : '') + '" data-act="kv" data-v="island">台面</button></div>';
  let body = '';
  if (kv === 'all') body = kitchenOverviewHtml(frozen, chilled, ambient, intro);
  else if (kv === 'fridge') {
    body = '<div class="fridge-stage"><div class="fridge-scene"><div class="fridge-3d ' + (S.openDoor ? 'focused' : '') + '"><div class="cab-face cab-top"></div><div class="cab-face cab-left"></div><div class="cab-face cab-right"></div><div class="cab-face cab-bottom"></div><div class="cab-back"></div><div class="comp-mid-bar"></div>' + fridgeDoorHtml('frozen', '冷冻', frozen, 'comp-upper') + fridgeDoorHtml('chilled', '冷藏', chilled, 'comp-lower') + '</div><div class="fridge-floor"></div></div></div>';
  } else {
    body = '<div class="counter-scene"><div class="counter-board"><div class="counter-board-head">台面<span>' + ambient.length + '</span></div>' + (ambient.length ? '<div class="counter-grid">' + ambient.map(i => '<div class="counter-item" data-act="edit-item" data-id="' + i.id + '"><div class="counter-item-name">' + esc(i.name_zh || i.name_en) + '</div><div class="counter-item-meta"><span>' + esc(fmtQty(i.quantity)) + (i.unit ? ' ' + esc(i.unit) : '') + '</span><b class="' + (i.days_left <= 3 ? 'warm' : '') + '">' + i.days_left + 'd</b></div></div>').join('') + '</div>' : '<div class="counter-empty">空</div>') + '</div></div>';
  }
  return tabs + (expCount > 0 ? '<div class="summary">' + expCount + ' 样临期</div>' : '') + body;
}

function kindSvg(kind) {
  if (kind === 'bottle') return '<svg viewBox="0 0 24 28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 2.5h5v4.5l3.5 4.2c.6.7 1 1.6 1 2.5v9.3c0 1.4-1.1 2.5-2.5 2.5h-9c-1.4 0-2.5-1.1-2.5-2.5v-9.3c0-.9.4-1.8 1-2.5l3.5-4.2V2.5z"/><path d="M5.5 14h13"/></svg>';
  return '<svg viewBox="0 0 24 28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 8h11"/><path d="M7.5 8v13a2.5 2.5 0 0 0 2.5 2.5h4a2.5 2.5 0 0 0 2.5-2.5V8"/><path d="M6 8l1-3.5h10l1 3.5"/><circle cx="9.8" cy="6.2" r="0.5" fill="currentColor"/><circle cx="12" cy="5.8" r="0.5" fill="currentColor"/><circle cx="14.2" cy="6.2" r="0.5" fill="currentColor"/></svg>';
}

function renderSpices() {
  const list = (S.data.spices || []).filter(s => s.enabled);
  if (list.length === 0) return `<div class="empty">空</div>`;
  const groups = [
    ['粉类', list.filter(s => s.kind === 'shaker')],
    ['水类型', list.filter(s => s.kind !== 'shaker')]
  ];
  return groups.filter(g => g[1].length).map(([title, arr]) => `<div class="group">${title}<span class="count">${arr.length}</span></div><div class="rows">${arr.map(s => `
    <div class="row">
      <div class="row-main">
        <button class="spice-name-btn" data-act="edit-spice" data-id="${s.id}">${esc(s.name_en)}${s.name_zh && s.name_zh !== s.name_en ? `<span class="zh-inline">${esc(s.name_zh)}</span>` : ''}</button>
      </div>
      <div class="spice-right">
        <button class="kind-icon" data-act="toggle-kind" data-id="${s.id}" aria-label="kind">${kindSvg(s.kind)}</button>
        <div class="seg2">
          <button class="${s.status !== 'Out' ? 'active' : ''}" data-act="spice-status" data-id="${s.id}" data-status="OK">有</button>
          <button class="${s.status === 'Out' ? 'active out' : ''}" data-act="spice-status" data-id="${s.id}" data-status="Out">无</button>
        </div>
      </div>
    </div>`).join('')}</div>`).join('');
}

function recipeCard(r, mode) {
  let sub = '';
  if (mode === 'almost' && r.missing.length) sub = `<div class="card-sub">缺 ${r.missing.map(esc).join(' · ')}</div>`;
  else if (mode === 'clear' && r.expiring_used.length) sub = `<div class="card-sub warm-text">${r.expiring_used.map(e => esc(e.name) + ' ' + e.days_left + 'd').join(' · ')}</div>`;
  else if (mode === 'ai') sub = `<div class="card-sub">${r.ingredients.slice(0, 4).map(x => esc(x.name)).join(' · ')}</div>`;
  else if (r.missing.length) sub = `<div class="card-sub">缺 ${r.missing.map(esc).join(' · ')}</div>`;
  return `<div class="card">
    <div class="card-top" data-act="view-recipe" data-id="${r.id}">
      <div class="card-title">${esc(r.title)}${r.title_zh ? `<span class="card-zh">${esc(r.title_zh)}</span>` : ''}${r.source === 'ai' ? '<span class="ai-tag">AI</span>' : ''}</div>
      <div class="card-meta">${esc(r.minutes)} min</div>
    </div>
    ${sub}
    <div class="card-actions">
      <a href="${esc(xhsUrl(r.xhs_query || r.title))}" target="_blank" rel="noopener" data-stop="1">去小红书搜</a>
      ${mode === 'ai' ? `<button class="muted" data-act="save-ai-recipe" data-id="${r.id}">保存</button>` : ''}
      <span style="flex:1"></span>
      <button class="card-del" data-act="del-recipe" data-id="${r.id}">删除</button>
    </div>
  </div>`;
}

function renderRecipes() {
  const m = S.data.matches || { ready: [], almost: [], clear: [] };
  const aiList = (S.data.recipes || []).filter(r => r.source === 'ai');
  const sec = (title, arr, mode) => `<div class="group">${title}<span class="count">${arr.length}</span></div>${arr.length ? `<div class="cards">${arr.map(r => recipeCard(r, mode)).join('')}</div>` : ''}`;
  const total = m.ready.length + m.almost.length + m.clear.length + aiList.length;
  if (total === 0) return `<div class="empty">暂无菜谱</div>`;
  return `${aiList.length ? sec('推荐', aiList, 'ai') : ''}
    ${sec('现在能做', m.ready, 'ready')}
    ${sec('只差一点点', m.almost, 'almost')}
    ${sec('优先清库存', m.clear, 'clear')}`;
}

function openSheet(title, html, rightHtml = '') {
  $('#sheet-root').innerHTML = `<div class="backdrop" data-act="backdrop">
    <div class="sheet" role="dialog">
      <div class="sheet-bar"><div class="sheet-title">${esc(title)}</div><div style="display:flex;gap:14px;align-items:center">${rightHtml}<button class="muted" data-act="close-sheet">关闭</button></div></div>
      <div class="sheet-body">${html}</div>
    </div>
  </div>`;
  document.body.classList.add('sheet-open');
  syncViewport();
}
function closeSheet() {
  S.sheet = null;
  S.importPreview = null;
  $('#sheet-root').innerHTML = '';
  document.body.classList.remove('sheet-open', 'kb-open');
  sheetTyping = false;
  typingEl = null;
  setTimeout(syncViewport, 150);
}
let maxVVH = window.innerHeight || 800;
let minVVH = window.innerHeight || 800;
let touchMode = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
let sheetTyping = false;
let typingEl = null;
let focusInAt = 0;
function syncViewport() {
  const backdrop = document.querySelector('.backdrop');
  const sheet = document.querySelector('.sheet');
  const vv = window.visualViewport;
  if (!backdrop || !sheet) {
    document.body.classList.remove('kb-open');
    return;
  }
  const vhNow = vv ? vv.height : (window.innerHeight || maxVVH);
  if (sheetTyping) minVVH = Math.min(minVVH, vhNow);
  else minVVH = vhNow;
  if (sheetTyping && touchMode && Date.now() - focusInAt > 500 && vhNow >= minVVH + 80 && vhNow >= maxVVH * 0.88) {
    sheetTyping = false;
    typingEl = null;
  }
  const kbOpen = touchMode && sheetTyping && typingEl && document.contains(typingEl);
  document.body.classList.toggle('kb-open', kbOpen);
  if (!kbOpen) {
    document.documentElement.style.removeProperty('--vv-h');
    sheet.style.top = '';
    sheet.style.height = '';
    typingEl = null;
    return;
  }
  if (vv) maxVVH = Math.max(maxVVH, vv.height, window.innerHeight || 0);
  maxVVH = Math.max(maxVVH, window.innerHeight || 0);
  let visH;
  if (vv && vv.height < maxVVH * 0.92) visH = vv.height;
  else if (window.innerHeight && window.innerHeight < maxVVH * 0.92) visH = window.innerHeight;
  else visH = Math.round(maxVVH * 0.56);
  visH = Math.max(200, Math.min(visH, maxVVH));
  if (vv) document.documentElement.style.setProperty('--vv-h', visH + 'px');
  const visTop = document.documentElement.getBoundingClientRect().top + (vv ? vv.offsetTop : 0);
  sheet.style.top = '0px';
  sheet.style.height = Math.max(180, visH - 8) + 'px';
  const delta = (visTop + 4) - sheet.getBoundingClientRect().top;
  sheet.style.top = delta + 'px';
  const body = sheet.querySelector('.sheet-body');
  if (body && typingEl && body.contains(typingEl)) {
    const bodyRect = body.getBoundingClientRect();
    const ir = typingEl.getBoundingClientRect();
    const safeTop = bodyRect.top + 40;
    const safeBot = Math.min(bodyRect.bottom, visTop + visH - 8) - 52;
    if (ir.top < safeTop || ir.bottom > safeBot) {
      body.scrollTop += ir.top - (bodyRect.top + body.clientHeight * 0.3);
      body.scrollTop = Math.max(0, Math.min(body.scrollTop, body.scrollHeight - body.clientHeight));
    }
  }
}

function normCatQ(s) {
  return String(s || '').trim().toLowerCase().replace(/[\s\-_·,，。.()（）]/g, '');
}
function matchFoodLocal(query) {
  const q = normCatQ(query);
  if (!q || !S.catalog || !S.catalog.length) return null;
  let best = null, bestScore = 0;
  for (const it of S.catalog) {
    const terms = [it.zh, String(it.en || '').toLowerCase(), ...(it.aliases || [])];
    let itemScore = 0;
    for (const tRaw of terms) {
      const t = normCatQ(tRaw);
      if (!t) continue;
      if (t === q) itemScore = Math.max(itemScore, 10000 + t.length * 20);
      else if (t.length >= 2 && q.length >= 2 && (q.includes(t) || t.includes(q))) {
        itemScore = Math.max(itemScore, Math.min(t.length, q.length) * 30 - Math.abs(t.length - q.length) * 3 + (q.includes(t) ? 5 : 0));
      }
    }
    if (itemScore > bestScore) { bestScore = itemScore; best = it; }
  }
  return best ? { name_en: best.en, name_zh: best.zh, category: best.category, location: best.location, days: best.days, unit: best.unit } : null;
}
async function loadCatalog() {
  if (S.catalog && S.catalog.length) return;
  try { const r = await api('/api/catalog'); S.catalog = r.catalog || []; } catch {}
}
function updateAutoTag() {
  const tag = document.querySelector('#f-auto-tag');
  if (tag) tag.classList.toggle('hidden', !S.manual.autoDays);
}

function openAddItem(mode = 'manual') {
  S.sheet = { type: 'add-item', mode };
  renderAddItemSheet();
}
function saveManualForm() {
  if (!document.querySelector('#f-name')) return;
  S.manual = {
    name: document.querySelector('#f-name').value, loc: S.manual.loc,
    days: document.querySelector('#f-days').value, qty: document.querySelector('#f-qty').value,
    unit: document.querySelector('#f-unit').value,
    autoDays: S.manual.autoDays, autoUnit: S.manual.autoUnit
  };
}

function renderAddItemSheet() {
  const mode = S.sheet.mode;
  const tabs = `<div class="sheet-tabs">
    <button class="${mode === 'manual' ? 'active' : ''}" data-act="add-item-mode" data-mode="manual">手动</button>
    <button class="${mode === 'paste' ? 'active' : ''}" data-act="add-item-mode" data-mode="paste">粘贴导入</button>
  </div>`;
  let body = '';
  if (mode === 'manual') {
    body = `
      <div class="field"><label>名字</label><input id="f-name" autocomplete="off" value="${esc(S.manual.name)}"></div>
      <div class="field"><label>位置</label><div class="choice-row" id="f-locs">
        ${Object.entries(LOC_LABEL).map(([k, v]) => `<button class="choice ${S.manual.loc === k ? 'active' : ''}" data-act="manual-loc" data-loc="${k}">${v}</button>`).join('')}
      </div></div>
      <div class="grid2">
        <div class="field"><label>数量</label><input id="f-qty" type="number" step="any" value="${esc(S.manual.qty)}"></div>
        <div class="field"><label>单位</label><input id="f-unit" autocomplete="off" value="${esc(S.manual.unit)}"></div>
      </div>
      <div class="field"><label>保质天数<span class="auto-tag ${S.manual.autoDays ? '' : 'hidden'}" id="f-auto-tag">自动</span></label><input id="f-days" type="number" value="${esc(S.manual.days)}"></div>
      <div class="btn-row"><button class="primary-btn" data-act="submit-item">确认</button></div>`;
  } else {
    const prev = S.importPreview;
    body = `
      <div class="btn-row" style="margin:0 0 12px"><button class="ghost-btn" style="flex:1" data-act="copy-prompt">复制指令</button></div>
      <div class="field"><textarea id="paste-text" placeholder="粘贴 GPT 返回的 JSON">${esc(S.pasteText)}</textarea></div>
      <div class="btn-row" style="margin-top:0"><button class="ghost-btn" style="flex:1" data-act="parse-import">解析</button></div>
      <div id="import-preview">
        ${prev ? (prev.length ? prev.map((it, i) => `
          <div class="preview-item">
            <input type="checkbox" checked data-pv-check="${i}">
            <div class="preview-name"><div>${esc(it.name_zh || it.name_en)}</div>${it.name_zh && it.name_zh !== it.name_en ? `<div class="row-sub">${esc(it.name_en)}</div>` : ''}</div>
            <input class="preview-days" type="number" value="${it.shelf_days}" data-pv-days="${i}">
          </div>`).join('') + `<div class="btn-row"><button class="primary-btn" data-act="confirm-import">确认</button></div>` : '<div class="empty">未识别</div>') : ''}
      </div>`;
  }
  openSheet('入库', tabs + body);
}

function openEditItem(id) {
  const it = (S.data.items || []).find(x => x.id === id);
  if (!it) return;
  S.sheet = { type: 'edit-item', id, loc: it.location };
  const html = `
    <div class="field"><label>名字</label><input id="e-name" value="${esc(it.name_zh || it.name_en)}"></div>
    <div class="field"><label>位置</label><div class="choice-row">
      ${Object.entries(LOC_LABEL).map(([k, v]) => `<button class="choice ${it.location === k ? 'active' : ''}" data-act="edit-loc" data-loc="${k}">${v}</button>`).join('')}
    </div></div>
    <div class="grid2">
      <div class="field"><label>数量</label><input id="e-qty" type="number" step="any" value="${it.quantity}"></div>
      <div class="field"><label>单位</label><input id="e-unit" value="${esc(it.unit)}"></div>
    </div>
    <div class="field"><label>剩余天数 · 到期 ${esc(it.expires_at)}</label><input id="e-days" type="number" value="${it.days_left}"></div>
    <div class="btn-row">
      <button class="btn-danger" data-act="del-item" data-id="${it.id}">删除</button>
      <button class="ghost-btn" data-act="eat-item" data-id="${it.id}">吃掉</button>
      <button class="primary-btn" data-act="save-item" data-id="${it.id}">保存</button>
    </div>`;
  openSheet('食材', html);
}

function openSpiceSheet(mode = 'pick') {
  S.sheet = { type: 'spices', mode };
  const tabs = `<div class="sheet-tabs">
    <button class="${mode === 'pick' ? 'active' : ''}" data-act="spice-mode" data-mode="pick">勾选</button>
    <button class="${mode === 'paste' ? 'active' : ''}" data-act="spice-mode" data-mode="paste">粘贴导入</button>
  </div>`;
  let body = '';
  if (mode === 'pick') {
    const list = S.data.spices || [];
    body = `<div class="grid2" style="margin-bottom:14px">
        <div class="field" style="margin-bottom:0"><label>名字</label><input id="sp-new" autocomplete="off"></div>
        <div class="field" style="margin-bottom:0"><label>&nbsp;</label><button class="ghost-btn" style="width:100%;padding:11px 8px" data-act="add-custom-spice">添加</button></div>
      </div>
      <div class="spice-check-list">${list.map(s => `
      <div class="row" style="padding:11px 0">
        <label class="spice-label">
          <input type="checkbox" ${s.enabled ? 'checked' : ''} data-spice-check="${s.id}" style="width:18px;height:18px;accent-color:#141414;flex-shrink:0">
          <span style="font-size:16px">${esc(s.name_en)}${s.name_zh && s.name_zh !== s.name_en ? `<span class="zh-inline">${esc(s.name_zh)}</span>` : ''}</span>
        </label>
        <button class="btn-danger" style="padding:6px 2px;font-size:13px" data-act="del-spice" data-id="${s.id}">删除</button>
      </div>`).join('')}</div>`;
  } else {
    const prev = S.spicePreview;
    body = `
      <div class="btn-row" style="margin:0 0 12px"><button class="ghost-btn" style="flex:1" data-act="copy-spice-prompt">复制指令</button></div>
      <div class="field"><label>JSON</label><textarea id="spice-paste-text">${esc(S.spicePasteText)}</textarea></div>
      <div class="btn-row" style="margin-top:0"><button class="ghost-btn" style="flex:1" data-act="parse-spice-import">解析</button></div>
      <div id="spice-import-preview">
        ${prev ? (prev.length ? prev.map((it, i) => `
          <div class="preview-item">
            <input type="checkbox" checked data-spk-check="${i}">
            <div class="kind-icon" style="height:24px">${kindSvg(it.kind)}</div>
            <div class="preview-name"><div>${esc(it.name_zh || it.name_en)}</div>${it.name_zh && it.name_zh !== it.name_en ? `<div class="row-sub">${esc(it.name_en)}</div>` : ''}</div>
          </div>`).join('') + `<div class="btn-row"><button class="primary-btn" data-act="confirm-spice-import">确认</button></div>` : '<div class="empty">未识别</div>') : ''}
      </div>`;
  }
  openSheet('调料', tabs + body);
}

function openEditSpice(id) {
  const s = (S.data.spices || []).find(x => x.id === id);
  if (!s) return;
  S.sheet = { type: 'edit-spice', id, kind: s.kind || 'bottle' };
  const html = `
    <div class="field"><label>Name</label><input id="es-name" value="${esc(s.name_en)}"></div>
    <div class="field"><label>中文名</label><input id="es-zh" value="${esc(s.name_zh || '')}"></div>
    <div class="field"><label>形态</label><div class="choice-row">
      <button class="choice ${S.sheet.kind === 'bottle' ? 'active' : ''}" data-act="edit-spice-kind" data-kind="bottle">瓶装</button>
      <button class="choice ${S.sheet.kind === 'shaker' ? 'active' : ''}" data-act="edit-spice-kind" data-kind="shaker">撒罐</button>
    </div></div>
    <div class="btn-row">
      <button class="btn-danger" data-act="del-spice" data-id="${s.id}">删除</button>
      <button class="primary-btn" data-act="save-spice" data-id="${s.id}">保存</button>
    </div>`;
  openSheet('调料', html);
}

function openRecipeDetail(id) {
  const r = (S.data.recipes || []).find(x => x.id === id);
  if (!r) return;
  S.sheet = { type: 'recipe-detail', id };
  const html = `
    ${r.title_zh && r.title !== r.title_zh ? `<div class="row-sub">${esc(r.title_zh)}</div>` : ''}
    <div class="ing-list">${r.ingredients.map(i => `<div>${esc(i.name)}${i.qty ? ' · ' + esc(i.qty) + (i.unit ? ' ' + esc(i.unit) : '') : ''}</div>`).join('') || '<div>—</div>'}</div>
    ${r.spices.length ? `<div class="row-sub" style="margin-top:10px">${r.spices.map(esc).join(' · ')}</div>` : ''}
    <div class="steps-text">${esc(r.steps || '')}</div>
    <div class="btn-row">
      <button class="btn-danger" data-act="del-recipe" data-id="${r.id}">删除</button>
      <button class="ghost-btn" data-act="edit-recipe" data-id="${r.id}">编辑</button>
      <a class="ghost-btn" style="flex:1" href="${esc(xhsUrl(r.xhs_query || r.title))}" target="_blank" rel="noopener">去小红书搜</a>
    </div>`;
  openSheet(r.title, html);
}

function openRecipeForm(id) {
  const r = id ? (S.data.recipes || []).find(x => x.id === id) : null;
  S.sheet = { type: 'recipe-form', id: r ? r.id : null, selectedSpices: r ? [...r.spices] : [] };
  const enabledSpices = (S.data.spices || []).filter(s => s.enabled || (r && r.spices.includes(s.name_en)));
  const ingsText = r ? r.ingredients.map(i => i.name + (i.qty ? ' ' + i.qty + (i.unit || '') : '')).join(', ') : '';
  const html = `
    <div class="field"><label>菜名</label><input id="r-title" value="${esc(r ? r.title : '')}" placeholder="English or 中文"></div>
    <div class="grid2">
      <div class="field"><label>副标题</label><input id="r-zh" value="${esc(r ? r.title_zh : '')}" placeholder="可选"></div>
      <div class="field"><label>分钟</label><input id="r-min" type="number" value="${r ? r.minutes : 15}"></div>
    </div>
    <div class="field"><label>食材</label><textarea id="r-ings" style="min-height:76px" placeholder="Chicken Breast 200g, Tomato 2">${esc(ingsText)}</textarea></div>
    <div class="field"><label>调料</label><div class="spice-chip-box">
      ${enabledSpices.map(s => `<button class="choice ${S.sheet.selectedSpices.includes(s.name_en) ? 'active' : ''}" data-act="toggle-r-spice" data-name="${esc(s.name_en)}">${esc(s.name_en)}</button>`).join('')}
    </div></div>
    <div class="field"><label>步骤</label><textarea id="r-steps" placeholder="每行一步">${esc(r ? r.steps : '')}</textarea></div>
    <div class="field"><label>小红书关键词</label><input id="r-xhs" value="${esc(r ? r.xhs_query : '')}" placeholder="默认同菜名"></div>
    <div class="btn-row">${r ? `<button class="btn-danger" data-act="del-recipe" data-id="${r.id}">删除</button>` : ''}<button class="primary-btn" data-act="save-recipe-form">保存</button></div>`;
  openSheet(r ? '编辑菜谱' : '新菜谱', html);
}

async function doLogin() {
  const pwd = ($('#pwd') && $('#pwd').value) || '';
  try {
    await api('/api/login', 'POST', { password: pwd });
    S.user = true;
    render();
    await Promise.all([loadData(), loadCatalog()]);
  } catch (e) {
    const el = $('#login-err');
    if (el) el.textContent = e.message;
  }
}
async function loadData(silent = false) {
  try {
    S.data = await api('/api/bootstrap');
    render();
  } catch (e) {
    if (!silent && S.user) toast(e.message);
  }
}

function parseIngLine(text) {
  return String(text || '').split(/[\n,，、;；]+/).map(s => s.trim()).filter(Boolean).map(seg => {
    const m = seg.match(/^(.+?)(?:\s+(\d+(?:\.\d+)?)\s*([a-zA-Z]+))$/);
    if (m) return { name: m[1].trim(), qty: Number(m[2]), ...(m[3] ? { unit: m[3] } : {}) };
    return { name: seg };
  });
}

async function handleAct(act, el, e) {
  if (act === 'login') return doLogin();
  if (act === 'tab') { S.tab = el.dataset.tab; render(); return; }
  if (act === 'fridge-door') {
    const loc = el.dataset.loc;
    S.openDoor = S.openDoor === loc ? null : loc;
    document.querySelectorAll('.fridge-3d .door').forEach(d => d.classList.toggle('open', d.dataset.loc === S.openDoor));
    const cab = document.querySelector('.fridge-3d');
    if (cab) cab.classList.toggle('focused', !!S.openDoor);
    return;
  }
  if (act === 'kv') { S.kitchenView = el.dataset.v || 'all'; render(); return; }
  if (act === 'close-sheet') return closeSheet();
  if (act === 'backdrop') { if (e.target === el) closeSheet(); return; }
  if (act === 'add-item') { S.manual = defaultManual(); if (S.kitchenView === 'island') { S.manual.loc = 'ambient'; S.manual.days = DEFAULT_SHELF.ambient || 14; } else if (S.openDoor) { S.manual.loc = S.openDoor; S.manual.days = DEFAULT_SHELF[S.openDoor] || 4; } S.importPreview = null; return openAddItem('manual'); }
  if (act === 'add-item-mode') {
    saveManualForm();
    if (S.sheet && S.sheet.mode === 'paste') S.pasteText = ($('#paste-text') && $('#paste-text').value) || S.pasteText;
    openAddItem(el.dataset.mode);
    return;
  }
  if (act === 'manual-loc') {
    saveManualForm();
    S.manual.loc = el.dataset.loc;
    S.manual.days = DEFAULT_SHELF[S.manual.loc] || 4;
    S.manual.autoDays = true;
    el.parentElement.querySelectorAll('.choice').forEach(b => b.classList.toggle('active', b.dataset.loc === S.manual.loc));
    if (document.querySelector('#f-days')) document.querySelector('#f-days').value = S.manual.days;
    updateAutoTag();
    return;
  }
  if (act === 'submit-item') {
    const rawName = document.querySelector('#f-name').value.trim();
    if (!rawName) return toast('填名字');
    const hit = matchFoodLocal(rawName);
    const hasCn = /[\u4e00-\u9fa5]/.test(rawName);
    const nameEn = hit ? hit.name_en : rawName;
    const nameZh = hit ? (hasCn ? rawName : hit.name_zh) : (hasCn ? rawName : '');
    const shelf = Number(document.querySelector('#f-days').value) || DEFAULT_SHELF[S.manual.loc] || 4;
    const r = await api('/api/items', 'POST', {
      name_en: nameEn, name_zh: nameZh, location: S.manual.loc,
      quantity: Number(document.querySelector('#f-qty').value) || 1,
      unit: document.querySelector('#f-unit').value.trim(), shelf_days: shelf
    });
    S.data = r.data;
    S.manual = defaultManual();
    closeSheet();
    render();
    toast('已入库');
    return;
  }
  if (act === 'copy-prompt') {
    try {
      const p = await api('/api/prompt');
      S.prompt = p.prompt || S.prompt;
    } catch {}
    try { await navigator.clipboard.writeText(S.prompt); }
    catch {
      const ta = document.createElement('textarea');
      ta.value = S.prompt; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
    toast('已复制');
    return;
  }
  if (act === 'parse-import') {
    const text = $('#paste-text').value;
    S.pasteText = text;
    el.classList.add('busy');
    try {
      const r = await api('/api/import/parse', 'POST', { text });
      S.importPreview = r.items.map(it => ({ ...it, shelf_days: Math.max(0, Math.round((Date.parse(it.expires_at) - Date.parse(S.data.today)) / 86400000)) }));
      renderAddItemSheet();
    } catch (err) { toast(err.message); }
    return;
  }
  if (act === 'confirm-import') {
    const items = [];
    document.querySelectorAll('[data-pv-check]').forEach(cb => {
      if (cb.checked) {
        const idx = Number(cb.dataset.pvCheck);
        const daysEl = document.querySelector(`[data-pv-days="${idx}"]`);
        const base = { ...S.importPreview[idx] };
        delete base.shelf_days;
        items.push({ ...base, shelf_days: Number(daysEl.value) || 0 });
      }
    });
    if (!items.length) return closeSheet();
    const r = await api('/api/items', 'POST', { items });
    S.data = r.data;
    S.pasteText = '';
    closeSheet();
    render();
    toast('已入库');
    return;
  }
  if (act === 'edit-item') return openEditItem(Number(el.dataset.id));
  if (act === 'edit-loc') {
    S.sheet.loc = el.dataset.loc;
    el.parentElement.querySelectorAll('.choice').forEach(b => b.classList.toggle('active', b.dataset.loc === S.sheet.loc));
    return;
  }
  if (act === 'save-item') {
    const id = Number(el.dataset.id);
    const rawName = document.querySelector('#e-name').value.trim();
    if (!rawName) return toast('填名字');
    const old = (S.data.items || []).find(x => x.id === id) || {};
    let nameEn = old.name_en, nameZh = old.name_zh;
    if (rawName !== (old.name_zh || old.name_en)) {
      const hit = matchFoodLocal(rawName);
      const hasCn = /[\u4e00-\u9fa5]/.test(rawName);
      nameEn = hit ? hit.name_en : rawName;
      nameZh = hit ? (hasCn ? rawName : hit.name_zh) : (hasCn ? rawName : '');
    }
    const days = Number(document.querySelector('#e-days').value) || 0;
    const exp = new Date(Date.parse(S.data.today) + days * 86400000).toISOString().slice(0, 10);
    const r = await api('/api/items/' + id, 'PATCH', {
      name_en: nameEn, name_zh: nameZh, location: S.sheet.loc,
      quantity: Number(document.querySelector('#e-qty').value), unit: document.querySelector('#e-unit').value.trim(), expires_at: exp
    });
    S.data = r.data;
    closeSheet();
    render();
    return;
  }
  if (act === 'eat-item') {
    const r = await api('/api/items/' + Number(el.dataset.id), 'DELETE');
    S.data = r.data;
    closeSheet();
    render();
    toast('吃掉');
    return;
  }
  if (act === 'del-item') {
    const r = await api('/api/items/' + Number(el.dataset.id), 'DELETE');
    S.data = r.data;
    closeSheet();
    render();
    toast('已删除');
    return;
  }

  if (act === 'spice-status') {
    const id = Number(el.dataset.id);
    const status = el.dataset.status;
    const local = S.data.spices.find(s => s.id === id);
    if (local) local.status = status;
    render();
    try { await api('/api/spices/' + id, 'PATCH', { status }); } catch (err) { toast(err.message); loadData(true); }
    return;
  }
  if (act === 'toggle-kind') {
    const id = Number(el.dataset.id);
    const local = S.data.spices.find(s => s.id === id);
    if (!local) return;
    local.kind = local.kind === 'bottle' ? 'shaker' : 'bottle';
    render();
    try { await api('/api/spices/' + id, 'PATCH', { kind: local.kind }); } catch (err) { toast(err.message); loadData(true); }
    return;
  }
  if (act === 'add-spice') { S.spicePreview = null; return openSpiceSheet('pick'); }
  if (act === 'add-custom-spice') {
    const name = document.querySelector('#sp-new').value.trim();
    if (!name) return toast('填名字');
    const r = await api('/api/spices', 'POST', { name_en: name });
    S.data = r.data;
    render();
    openSpiceSheet('pick');
    toast('已添加');
    return;
  }
  if (act === 'spice-mode') {
    const ta = document.querySelector('#spice-paste-text');
    if (ta) S.spicePasteText = ta.value;
    return openSpiceSheet(el.dataset.mode);
  }
  if (act === 'copy-spice-prompt') {
    try {
      const p = await api('/api/prompt');
      S.spicePrompt = p.spicePrompt || S.spicePrompt || FALLBACK_SPICE_PROMPT;
    } catch { S.spicePrompt = S.spicePrompt || FALLBACK_SPICE_PROMPT; }
    try { await navigator.clipboard.writeText(S.spicePrompt); }
    catch {
      const ta = document.createElement('textarea');
      ta.value = S.spicePrompt; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
    toast('已复制');
    return;
  }
  if (act === 'parse-spice-import') {
    const text = document.querySelector('#spice-paste-text').value;
    S.spicePasteText = text;
    try {
      const r = await api('/api/import/parse', 'POST', { text, mode: 'spices' });
      S.spicePreview = r.items || [];
      openSpiceSheet('paste');
    } catch (err) { toast(err.message); }
    return;
  }
  if (act === 'confirm-spice-import') {
    const items = [];
    document.querySelectorAll('[data-spk-check]').forEach(cb => {
      if (cb.checked) items.push(S.spicePreview[Number(cb.dataset.spkCheck)]);
    });
    if (!items.length) { closeSheet(); return; }
    const r = await api('/api/spices', 'POST', { items });
    S.data = r.data;
    S.spicePreview = null;
    S.spicePasteText = '';
    closeSheet();
    render();
    toast('已添加');
    return;
  }
  if (act === 'edit-spice') return openEditSpice(Number(el.dataset.id));
  if (act === 'edit-spice-kind') {
    S.sheet.kind = el.dataset.kind;
    el.parentElement.querySelectorAll('.choice').forEach(b => b.classList.toggle('active', b.dataset.kind === S.sheet.kind));
    return;
  }
  if (act === 'save-spice') {
    const name = $('#es-name').value.trim();
    if (!name) return toast('填名字');
    const r = await api('/api/spices/' + Number(el.dataset.id), 'PATCH', {
      name_en: name, name_zh: $('#es-zh').value.trim(), kind: S.sheet.kind
    });
    S.data = r.data;
    closeSheet();
    render();
    toast('已保存');
    return;
  }
  if (act === 'del-spice') {
    const wasManage = S.sheet && S.sheet.type === 'spices';
    const r = await api('/api/spices/' + Number(el.dataset.id), 'DELETE');
    S.data = r.data;
    render();
    if (wasManage) openSpiceSheet(S.sheet && S.sheet.mode || 'pick'); else closeSheet();
    toast('已删除');
    return;
  }
  if (act === 'gen-recipes') {
    if (S.genBusy) return;
    S.genBusy = true;
    render();
    try {
      const r = await api('/api/recipes/generate', 'POST', {});
      S.data = r.data;
      S.genBusy = false;
      S.tab = 'recipes';
      render();
      toast('已生成 ' + r.count);
    } catch (err) {
      S.genBusy = false;
      render();
      toast(err.message);
    }
    return;
  }
  if (act === 'add-recipe') return openRecipeForm(null);
  if (act === 'view-recipe') return openRecipeDetail(Number(el.dataset.id));
  if (act === 'edit-recipe') return openRecipeForm(Number(el.dataset.id));
  if (act === 'toggle-r-spice') {
    const name = el.dataset.name;
    const arr = S.sheet.selectedSpices;
    const i = arr.indexOf(name);
    if (i >= 0) arr.splice(i, 1); else arr.push(name);
    el.classList.toggle('active', i < 0);
    return;
  }
  if (act === 'save-ai-recipe') {
    const id = Number(el.dataset.id);
    const r = await api('/api/recipes/' + id, 'PATCH', { source: 'custom' });
    S.data = r.data;
    render();
    toast('已保存');
    return;
  }
  if (act === 'del-recipe') {
    const r = await api('/api/recipes/' + Number(el.dataset.id), 'DELETE');
    S.data = r.data;
    closeSheet();
    render();
    return;
  }
  if (act === 'save-recipe-form') {
    const title = $('#r-title').value.trim();
    if (!title) return toast('填菜名');
    const payload = {
      title, title_zh: $('#r-zh').value.trim(), minutes: Number($('#r-min').value) || 15,
      ingredients: parseIngLine($('#r-ings').value), spices: S.sheet.selectedSpices,
      steps: $('#r-steps').value, xhs_query: $('#r-xhs').value.trim() || title
    };
    const id = S.sheet.id;
    const r = id ? await api('/api/recipes/' + id, 'PATCH', payload) : await api('/api/recipes', 'POST', payload);
    S.data = r.data;
    closeSheet();
    render();
    return;
  }
}

function askConfirm(el) {
  if (el.dataset.confirm === '1') return true;
  el.dataset.confirm = '1';
  el.dataset.orig = el.textContent;
  el.textContent = '确认删除';
  el.classList.add('confirming');
  setTimeout(() => {
    if (!el.isConnected) return;
    el.dataset.confirm = '';
    el.textContent = el.dataset.orig || '删除';
    el.classList.remove('confirming');
  }, 3000);
  return false;
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  if (['del-item', 'del-spice', 'del-recipe'].includes(act)) {
    e.preventDefault();
    if (!askConfirm(el)) return;
  }
  handleAct(act, el, e).catch(err => toast(err.message));
});

document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.spiceCheck) {
    const id = Number(t.dataset.spiceCheck);
    api('/api/spices/' + id, 'PATCH', { enabled: t.checked }).then(r => { S.data = r.data; render(); }).catch(err => toast(err.message));
  }
});

document.addEventListener('input', e => {
  const t = e.target;
  if (!t || !t.id || !S.sheet) return;
  if (t.id === 'f-name') {
    S.manual.name = t.value;
    const hit = matchFoodLocal(t.value.trim());
    if (hit) {
      S.manual.loc = hit.location;
      document.querySelectorAll('#f-locs .choice').forEach(b => b.classList.toggle('active', b.dataset.loc === hit.location));
      const daysEl = document.querySelector('#f-days');
      if (daysEl) daysEl.value = hit.days;
      S.manual.days = hit.days;
      S.manual.autoDays = true;
      const unitEl = document.querySelector('#f-unit');
      if (unitEl && (!unitEl.value.trim() || S.manual.autoUnit)) {
        unitEl.value = hit.unit || '';
        S.manual.unit = unitEl.value;
        S.manual.autoUnit = true;
      }
    } else {
      S.manual.autoDays = false;
    }
    updateAutoTag();
  } else if (t.id === 'f-days') {
    S.manual.autoDays = false;
    S.manual.days = t.value;
    updateAutoTag();
  } else if (t.id === 'f-unit') {
    S.manual.unit = t.value;
    S.manual.autoUnit = false;
  } else if (t.id === 'f-qty') {
    S.manual.qty = t.value;
  }
});

document.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') touchMode = false;
  else if (e.pointerType === 'touch') touchMode = true;
  if (!document.body.classList.contains('kb-open')) return;
  const sheet = document.querySelector('.sheet');
  if (!sheet || !sheet.contains(e.target)) {
    sheetTyping = false;
    typingEl = null;
    setTimeout(syncViewport, 30);
  }
}, true);

document.addEventListener('focusin', e => {
  const t = e.target;
  if (!t.matches || !t.matches('input, textarea, select')) return;
  if (t.type === 'checkbox' || t.type === 'button') return;
  const sheet = document.querySelector('.sheet');
  if (sheet && sheet.contains(t) && touchMode) {
    sheetTyping = true;
    typingEl = t;
    focusInAt = Date.now();
    minVVH = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    for (const ms of [30, 150, 350, 650]) setTimeout(syncViewport, ms);
  }
});
document.addEventListener('focusout', () => {
  if (!sheetTyping) return;
  setTimeout(() => {
    if (!sheetTyping) return;
    const act = document.activeElement;
    const sheet = document.querySelector('.sheet');
    const stillInSheet = !!(act && sheet && sheet.contains(act) && act !== document.body);
    if (!stillInSheet) { sheetTyping = false; typingEl = null; }
    syncViewport();
  }, 260);
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const t = e.target;
  if (t && t.closest && t.closest('.sheet') && t.matches('input') && t.type !== 'checkbox') {
    e.preventDefault();
    sheetTyping = false;
    typingEl = null;
    t.blur();
    setTimeout(syncViewport, 30);
  }
});
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', syncViewport);
  window.visualViewport.addEventListener('scroll', syncViewport);
}
window.addEventListener('resize', syncViewport);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && S.user) loadData(true);
});

async function init() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  try { await api('/api/me'); S.user = true; } catch { S.user = false; }
  render();
  if (S.user) await Promise.all([loadData(), loadCatalog()]);
  setInterval(() => { if (S.user && document.visibilityState === 'visible') loadData(true); }, 60000);
}
init();
