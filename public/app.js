const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const TEMPLATES = [
  ['Chicken Breast', '鸡胸肉', 'meat', 'chilled', 4, 500, 'g'],
  ['Chicken Thigh', '鸡腿肉', 'meat', 'chilled', 4, 500, 'g'],
  ['Beef', '牛肉', 'meat', 'chilled', 4, 500, 'g'],
  ['Pork Belly', '五花肉', 'meat', 'chilled', 4, 500, 'g'],
  ['Pork Mince', '猪肉末', 'meat', 'chilled', 3, 400, 'g'],
  ['Bacon', '培根', 'meat', 'chilled', 7, 200, 'g'],
  ['Shrimp', '虾仁', 'meat', 'frozen', 30, 400, 'g'],
  ['Salmon', '三文鱼', 'meat', 'chilled', 3, 300, 'g'],
  ['Fish Fillet', '鱼片', 'meat', 'frozen', 30, 400, 'g'],
  ['Egg', '鸡蛋', 'dairy', 'chilled', 21, 10, 'pcs'],
  ['Milk', '牛奶', 'dairy', 'chilled', 7, 1, 'L'],
  ['Yogurt', '酸奶', 'dairy', 'chilled', 10, 4, 'cups'],
  ['Cheese', '芝士', 'dairy', 'chilled', 14, 200, 'g'],
  ['Butter', '黄油', 'dairy', 'chilled', 30, 200, 'g'],
  ['Tofu', '豆腐', 'veg', 'chilled', 5, 1, 'box'],
  ['Tomato', '番茄', 'veg', 'ambient', 5, 4, 'pcs'],
  ['Potato', '土豆', 'veg', 'ambient', 14, 500, 'g'],
  ['Onion', '洋葱', 'veg', 'ambient', 20, 3, 'pcs'],
  ['Carrot', '胡萝卜', 'veg', 'chilled', 14, 3, 'pcs'],
  ['Broccoli', '西兰花', 'veg', 'chilled', 5, 1, 'pcs'],
  ['Spinach', '菠菜', 'veg', 'chilled', 3, 300, 'g'],
  ['Cabbage', '卷心菜', 'veg', 'chilled', 10, 1, 'pcs'],
  ['Bok Choy', '小白菜', 'veg', 'chilled', 4, 300, 'g'],
  ['Cucumber', '黄瓜', 'veg', 'chilled', 7, 2, 'pcs'],
  ['Bell Pepper', '彩椒', 'veg', 'chilled', 7, 3, 'pcs'],
  ['Mushroom', '蘑菇', 'veg', 'chilled', 5, 200, 'g'],
  ['Garlic', '大蒜', 'veg', 'ambient', 30, 2, 'pcs'],
  ['Ginger', '生姜', 'veg', 'ambient', 21, 100, 'g'],
  ['Corn', '玉米', 'veg', 'ambient', 5, 2, 'pcs'],
  ['Apple', '苹果', 'fruit', 'ambient', 14, 4, 'pcs'],
  ['Banana', '香蕉', 'fruit', 'ambient', 5, 4, 'pcs'],
  ['Orange', '橙子', 'fruit', 'ambient', 12, 4, 'pcs'],
  ['Lemon', '柠檬', 'fruit', 'chilled', 14, 2, 'pcs'],
  ['Blueberry', '蓝莓', 'fruit', 'chilled', 5, 1, 'box'],
  ['Avocado', '牛油果', 'fruit', 'ambient', 4, 2, 'pcs'],
  ['Rice', '大米', 'other', 'ambient', 90, 1, 'bag']
];
const LOC_LABEL = { chilled: '冷藏', frozen: '冷冻', ambient: '常温' };
const DEFAULT_SHELF = { chilled: 4, frozen: 30, ambient: 14 };
const TAB_LABEL = { fridge: 'Fridge', spices: 'Spices', recipes: 'Recipes' };
const FALLBACK_PROMPT = 'Recognize the food ingredients from my photo. Output ONLY a strict JSON array with no markdown. Each item: name_en, name_zh, category (meat, veg, dairy, fruit, other), location (chilled, frozen, ambient), quantity, unit, shelf_days (integer days until expiry)';

const defaultManual = () => ({ name: '', zh: '', loc: 'chilled', days: 4, qty: '1', unit: '', cat: 'other', tpl: '' });
const S = { user: false, tab: 'fridge', filter: 'all', data: null, loading: false, genBusy: false, sheet: null, importPreview: null, pasteText: '', manualLoc: 'chilled', manualDays: 4, manual: defaultManual(), prompt: FALLBACK_PROMPT };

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

function renderFridge() {
  const all = S.data.items || [];
  const expCount = all.filter(i => i.days_left <= 3).length;
  const items = S.filter === 'all' ? all : all.filter(i => i.location === S.filter);
  const filters = [['all', '全部'], ['chilled', '冷藏'], ['frozen', '冷冻'], ['ambient', '常温']];
  return `
    <div class="filters">${filters.map(([k, v]) => `<button class="${S.filter === k ? 'active' : ''}" data-act="filter" data-f="${k}">${v}</button>`).join('')}</div>
    ${expCount > 0 ? `<div class="summary">${expCount} 样临期</div>` : ''}
    ${items.length === 0 ? `<div class="empty">空</div>` : `<div class="rows">${items.map(i => `
      <div class="row" data-act="edit-item" data-id="${i.id}">
        <div class="row-main">
          <div class="row-name">${esc(i.name_en)}</div>
          <div class="row-sub">${[i.name_zh && i.name_zh !== i.name_en ? i.name_zh : '', LOC_LABEL[i.location] || ''].filter(Boolean).map(esc).join(' · ')}</div>
        </div>
        <div class="row-right">
          <div class="days ${i.days_left <= 3 ? 'warm' : ''}">${i.days_left}d</div>
          <div class="qty">${esc(fmtQty(i.quantity))}${i.unit ? ' ' + esc(i.unit) : ''}</div>
        </div>
      </div>`).join('')}</div>`}`;
}

function kindSvg(kind) {
  if (kind === 'bottle') return '<svg viewBox="0 0 24 28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 2.5h5v4.5l3.5 4.2c.6.7 1 1.6 1 2.5v9.3c0 1.4-1.1 2.5-2.5 2.5h-9c-1.4 0-2.5-1.1-2.5-2.5v-9.3c0-.9.4-1.8 1-2.5l3.5-4.2V2.5z"/><path d="M5.5 14h13"/></svg>';
  return '<svg viewBox="0 0 24 28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 8h11"/><path d="M7.5 8v13a2.5 2.5 0 0 0 2.5 2.5h4a2.5 2.5 0 0 0 2.5-2.5V8"/><path d="M6 8l1-3.5h10l1 3.5"/><circle cx="9.8" cy="6.2" r="0.5" fill="currentColor"/><circle cx="12" cy="5.8" r="0.5" fill="currentColor"/><circle cx="14.2" cy="6.2" r="0.5" fill="currentColor"/></svg>';
}

function renderSpices() {
  const list = (S.data.spices || []).filter(s => s.enabled);
  if (list.length === 0) return `<div class="empty">空</div>`;
  return `<div class="rows">${list.map(s => `
    <div class="row">
      <div class="row-main">
        <button class="spice-name-btn" data-act="edit-spice" data-id="${s.id}">${esc(s.name_en)}${s.name_zh ? `<span class="zh-inline">${esc(s.name_zh)}</span>` : ''}</button>
      </div>
      <div class="spice-right">
        <button class="kind-icon" data-act="toggle-kind" data-id="${s.id}" aria-label="kind">${kindSvg(s.kind)}</button>
        <div class="seg3">
          ${['OK', 'Low', 'Out'].map(st => `<button data-s="${st}" class="${s.status === st ? 'active' : ''}" data-act="spice-status" data-id="${s.id}" data-status="${st}">${st}</button>`).join('')}
        </div>
      </div>
    </div>`).join('')}</div>`;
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
  if (vv && vv.height < maxVVH * 0.85) kbShrinkSeen = true;
  if (kbShrinkSeen && vv && vv.height >= maxVVH * 0.95 && (window.innerHeight >= maxVVH * 0.95 || window.innerHeight < maxVVH * 0.85)) { kbShrinkSeen = false; sheetTyping = false; typingEl = null; }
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

function openAddItem(mode = 'manual') {
  S.sheet = { type: 'add-item', mode };
  S.manualLoc = S.manual.loc;
  S.manualDays = Number(S.manual.days) || DEFAULT_SHELF[S.manualLoc] || 4;
  renderAddItemSheet();
}
function saveManualForm() {
  if (!$('#f-name')) return;
  S.manual = {
    name: $('#f-name').value, zh: $('#f-zh').value, loc: S.manualLoc,
    days: $('#f-days').value, qty: $('#f-qty').value, unit: $('#f-unit').value,
    cat: $('#f-cat').value, tpl: ($('#f-tpl') && $('#f-tpl').value) || ''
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
      <div class="field"><label>模板</label><select id="f-tpl" data-act="pick-tpl">
        <option value="">选择常见食材</option>
        ${TEMPLATES.map((t, i) => `<option value="${i}" ${String(S.manual.tpl) === String(i) ? 'selected' : ''}>${esc(t[0])} ${esc(t[1])}</option>`).join('')}
      </select></div>
      <div class="grid2">
        <div class="field"><label>英文名</label><input id="f-name" value="${esc(S.manual.name)}"></div>
        <div class="field"><label>中文名</label><input id="f-zh" value="${esc(S.manual.zh)}"></div>
      </div>
      <div class="field"><label>位置</label><div class="choice-row" id="f-locs">
        ${Object.entries(LOC_LABEL).map(([k, v]) => `<button class="choice ${S.manualLoc === k ? 'active' : ''}" data-act="manual-loc" data-loc="${k}">${v}</button>`).join('')}
      </div></div>
      <div class="grid2">
        <div class="field"><label>数量</label><input id="f-qty" type="number" step="any" value="${esc(S.manual.qty)}"></div>
        <div class="field"><label>单位</label><input id="f-unit" placeholder="g / pcs / bag" value="${esc(S.manual.unit)}"></div>
      </div>
      <div class="grid2">
        <div class="field"><label>保质天数</label><input id="f-days" type="number" value="${esc(S.manual.days)}"></div>
        <div class="field"><label>分类</label><select id="f-cat">
          ${[['meat','Meat'],['veg','Veg'],['dairy','Dairy'],['fruit','Fruit'],['other','Other']].map(([v,l]) => `<option value="${v}" ${S.manual.cat === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select></div>
      </div>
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
            <div class="preview-name"><div>${esc(it.name_en)}</div>${it.name_zh ? `<div class="row-sub">${esc(it.name_zh)}</div>` : ''}</div>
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
    <div class="grid2">
      <div class="field"><label>Name</label><input id="e-name" value="${esc(it.name_en)}"></div>
      <div class="field"><label>中文名</label><input id="e-zh" value="${esc(it.name_zh)}"></div>
    </div>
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

function openSpiceSheet() {
  S.sheet = { type: 'spices' };
  const list = S.data.spices || [];
  const html = `<div class="spice-check-list">${list.map(s => `
    <div class="row" style="padding:12px 0">
      <label class="spice-label">
        <input type="checkbox" ${s.enabled ? 'checked' : ''} data-spice-check="${s.id}" style="width:18px;height:18px;accent-color:#141414;flex-shrink:0">
        <span>${esc(s.name_en)}${s.name_zh ? `<span class="zh-inline">${esc(s.name_zh)}</span>` : ''}</span>
      </label>
      <button class="btn-danger" style="padding:6px 2px;font-size:13px" data-act="del-spice" data-id="${s.id}">删除</button>
    </div>`).join('')}</div>
    <div class="grid2" style="margin-top:16px"><div class="field"><label>自定义</label><input id="sp-new" placeholder="English name"></div><div class="field"><label>中文名</label><input id="sp-zh" placeholder="可选"></div></div>
    <div class="btn-row"><button class="primary-btn" data-act="add-custom-spice">确认</button></div>`;
  openSheet('调料', html);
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
    await loadData();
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
  if (act === 'filter') { S.filter = el.dataset.f; render(); return; }
  if (act === 'close-sheet') return closeSheet();
  if (act === 'backdrop') { if (e.target === el) closeSheet(); return; }
  if (act === 'add-item') { S.manual = defaultManual(); S.importPreview = null; return openAddItem('manual'); }
  if (act === 'add-item-mode') {
    saveManualForm();
    if (S.sheet && S.sheet.mode === 'paste') S.pasteText = ($('#paste-text') && $('#paste-text').value) || S.pasteText;
    openAddItem(el.dataset.mode);
    return;
  }
  if (act === 'manual-loc') {
    saveManualForm();
    S.manualLoc = el.dataset.loc;
    S.manualDays = DEFAULT_SHELF[S.manualLoc] || 4;
    S.manual.loc = S.manualLoc;
    S.manual.days = S.manualDays;
    el.parentElement.querySelectorAll('.choice').forEach(b => b.classList.toggle('active', b.dataset.loc === S.manualLoc));
    if ($('#f-days')) $('#f-days').value = S.manualDays;
    return;
  }
  if (act === 'submit-item') {
    const nameEn = $('#f-name').value.trim();
    const nameZh = $('#f-zh').value.trim();
    if (!nameEn && !nameZh) return toast('填名字');
    const shelf = Number($('#f-days').value) || DEFAULT_SHELF[S.manualLoc];
    const r = await api('/api/items', 'POST', {
      name_en: nameEn || nameZh, name_zh: nameZh, location: S.manualLoc, category: $('#f-cat').value,
      quantity: Number($('#f-qty').value) || 1, unit: $('#f-unit').value.trim(), shelf_days: shelf
    });
    S.data = r.data;
    S.manual = defaultManual();
    S.manualLoc = 'chilled';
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
    if (!$('#e-name').value.trim() && !$('#e-zh').value.trim()) return toast('填名字');
    const days = Number($('#e-days').value) || 0;
    const exp = new Date(Date.parse(S.data.today) + days * 86400000).toISOString().slice(0, 10);
    const r = await api('/api/items/' + id, 'PATCH', {
      name_en: $('#e-name').value.trim(), name_zh: $('#e-zh').value.trim(), location: S.sheet.loc,
      quantity: Number($('#e-qty').value), unit: $('#e-unit').value.trim(), expires_at: exp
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
  if (act === 'add-spice') return openSpiceSheet();
  if (act === 'add-custom-spice') {
    const name = $('#sp-new').value.trim();
    if (!name) return toast('填名字');
    const r = await api('/api/spices', 'POST', { name_en: name, name_zh: ($('#sp-zh') && $('#sp-zh').value.trim()) || '' });
    S.data = r.data;
    render();
    openSpiceSheet();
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
    if (wasManage) openSpiceSheet(); else closeSheet();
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
  if (t.id === 'f-tpl' && t.value !== '') {
    const tpl = TEMPLATES[Number(t.value)];
    if (!tpl) return;
    S.manualLoc = tpl[3];
    S.manualDays = tpl[4];
    $('#f-name').value = tpl[0];
    $('#f-zh').value = tpl[1];
    $('#f-qty').value = tpl[5];
    $('#f-unit').value = tpl[6];
    $('#f-days').value = tpl[4];
    $('#f-cat').value = tpl[2];
    document.querySelectorAll('#f-locs .choice').forEach(b => b.classList.toggle('active', b.dataset.loc === tpl[3]));
    saveManualForm();
  }
  if (t.dataset.spiceCheck) {
    const id = Number(t.dataset.spiceCheck);
    api('/api/spices/' + id, 'PATCH', { enabled: t.checked }).then(r => { S.data = r.data; render(); }).catch(err => toast(err.message));
  }
});

document.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') touchMode = false;
  else if (e.pointerType === 'touch') touchMode = true;
  if (!document.body.classList.contains('kb-open')) return;
  const t = e.target;
  const isInput = t && t.closest && t.closest('input, textarea, select') && !t.matches('input[type="checkbox"], input[type="button"], input[type="radio"]');
  if (!isInput) {
    sheetTyping = false;
    typingEl = null;
    setTimeout(syncViewport, 30);
    setTimeout(syncViewport, 200);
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
    const act = document.activeElement;
    const sheet = document.querySelector('.sheet');
    const stillTyping = !!(act && sheet && sheet.contains(act) && act.matches('input, textarea, select') && act.type !== 'checkbox' && act.type !== 'button');
    if (!stillTyping) { sheetTyping = false; typingEl = null; }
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
  if (S.user) await loadData();
  setInterval(() => { if (S.user && document.visibilityState === 'visible') loadData(true); }, 60000);
}
init();
