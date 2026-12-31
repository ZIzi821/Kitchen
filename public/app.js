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

let isoBox2D = null;
function isoP(x, yUp, z) {
  const p = [(x - z) * 0.866, (x + z) * 0.38 - yUp];
  if (isoBox2D) {
    isoBox2D.minX = Math.min(isoBox2D.minX, p[0]);
    isoBox2D.maxX = Math.max(isoBox2D.maxX, p[0]);
    isoBox2D.minY = Math.min(isoBox2D.minY, p[1]);
    isoBox2D.maxY = Math.max(isoBox2D.maxY, p[1]);
  }
  return p;
}
function ptsStr(pts) {
  return pts.map(p => (Math.round(p[0]*10)/10) + ',' + (Math.round(p[1]*10)/10)).join(' ');
}
function isoBox(x, yUp, w, h, z, d, fill) {
  // fill: {top, left, right, stroke}
  const y0 = yUp, y1 = yUp + h;
  const top = [[x,y1,z],[x+w,y1,z],[x+w,y1,z+d],[x,y1,z+d]].map(p => isoP(p[0],p[1],p[2]));
  const rf = [[x+w,y0,z],[x+w,y1,z],[x+w,y1,z+d],[x+w,y0,z+d]].map(p => isoP(p[0],p[1],p[2]));
  const ff = [[x,y0,z+d],[x,y1,z+d],[x+w,y1,z+d],[x+w,y0,z+d]].map(p => isoP(p[0],p[1],p[2]));
  const st = fill.stroke || 'none';
  const sw = fill.strokeWidth || 1;
  const common = 'stroke="' + st + '" stroke-width="' + sw + '" stroke-linejoin="round"';
  return '<polygon points="' + ptsStr(rf) + '" fill="' + fill.right + '" ' + common + '/>' +
         '<polygon points="' + ptsStr(ff) + '" fill="' + fill.left + '" ' + common + '/>' +
         '<polygon points="' + ptsStr(top) + '" fill="' + fill.top + '" ' + common + '/>';
}
function kitchenOverviewHtml(frozen, chilled, ambient, intro) {
  isoBox2D = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  const W = { top:'#f4f5f8', left:'#ffffff', right:'#e3e7ee', stroke:'#c2c7d1' };
  const CAR = { top:'#d5dae4', left:'#cfd4de', right:'#c4cad6', stroke:'#b6bcc8' };
  const DARK = { top:'#242429', left:'#1c1c20', right:'#151518', stroke:'#101013' };
  const STEEL = { top:'#dde0e7', left:'#c5cad4', right:'#b4bbc8', stroke:'#aeb5c2' };
  const FDOOR = { top:'#eef0f5', left:'#eceff5', right:'#d8dde6', stroke:'#b4bac6' };
  const ISL = { top:'#222227', left:'#2a2a30', right:'#1e1e23', stroke:'#131316' };
  const ISLT = { top:'#18181c', left:'#1e1e23', right:'#151519', stroke:'#0d0d10' };
  const boxes = [];
  const add = (x, yUp, w, h, z, d, fill, layer = 0, tag = '') => boxes.push({ depth: (x + w/2) + (z + d/2) + layer, x, yUp, w, h, z, d, fill, tag });
  // Left tall oven tower (leftmost 台子/柜)
  add(-186, 0, 52, 266, 0, 52, W);
  add(-180, 138, 40, 56, 52, 2, STEEL, 0.2);
  add(-176, 148, 32, 36, 54, 1, DARK, 0.3);
  add(-176, 186, 32, 2, 54, 2, DARK, 0.4);
  // Left counter next to oven (另一个台子) + corner turn (拐角)
  add(-130, 0, 96, 104, 0, 52, W);
  add(-132, 104, 102, 8, -3, 59, DARK, 1);
  // L corner along z on left side going forward (拐角 turning)
  add(-130, 0, 50, 104, 56, 74, W);
  add(-132, 104, 54, 8, 56, 78, DARK, 1.1);
  // Back run continuing right from corner (water area 水池)
  add(-28, 0, 112, 104, 0, 52, W);
  add(-30, 104, 116, 8, -3, 59, DARK, 1.2);
  // Upper white cabinets along back wall from above left counter to sink
  for (let i = 0; i < 4; i++) add(-78 + i*50, 180, 47, 64, 0, 28, W);
  // Black backsplash
  add(-28, 113, 112, 65, -1, 2, DARK);
  // Sink on counter above back run (水池)
  add(8, 112.3, 52, 1, 8, 36, { top:'#5b606a', left:'#5b606a', right:'#5b606a', stroke:'#8f96a3' }, 2);
  // Faucet (vertical line via thin box + spout)
  add(30, 112, 4, 28, 4, 4, STEEL, 3);
  add(22, 134, 12, 4, 4, 4, STEEL, 3.1);
  // Stove glass on left counter
  add(-114, 112.3, 52, 1, 10, 34, { top:'#141417', left:'#141417', right:'#141417', stroke:'#3a3a40' }, 2);
  // Fridge to the right of sink (右边是冰箱)
  add(94, 0, 74, 234, 0, 62, STEEL);
  add(96, 152, 70, 80, 62, 3, FDOOR, 0.5, 'frozen');
  add(96, 2, 70, 146, 62, 3, FDOOR, 0.5, 'chilled');
  add(159, 166, 3, 48, 65, 2, DARK, 0.8);
  add(159, 20, 3, 84, 65, 2, DARK, 0.8);
  // Black island counter in front-right (前景黑色台子)
  add(58, 0, 186, 96, 124, 94, ISL, 5, 'islandBody');
  add(52, 96, 198, 8, 118, 106, ISLT, 5.2, 'islandTop');
  // Sort back to front by depth (painter's algorithm, pure vector)
  boxes.sort((a, b) => a.depth - b.depth);
  let inner = '';
  for (const b of boxes) {
    if (b.tag === 'islandTop') {
      // Keep island top on island (draw within island group order)
    }
  }
  // Build groups per click target: overview order with island group on top of back stuff
  const drawBox = b => isoBox(b.x, b.yUp, b.w, b.h, b.z, b.d, b.fill);
  const fridgeBoxes = boxes.filter(b => b.x >= 94 && b.x < 170 && b.z < 70);
  const islandBoxes = boxes.filter(b => b.x >= 50 && b.x < 260 && b.z >= 115);
  const others = boxes.filter(b => !fridgeBoxes.includes(b) && !islandBoxes.includes(b));
  // Simpler: draw non-island others sorted, fridge sorted, then island group last (front-most foreground object)
  inner += others.map(drawBox).join('');
  inner += '<g data-act="kv" data-v="fridge" style="cursor:pointer">' + fridgeBoxes.map(drawBox).join('') + '</g>';
  inner += '<g data-act="kv" data-v="island" style="cursor:pointer">' + islandBoxes.map(drawBox).join('') + '</g>';
  // Fridge door labels drawn with affine matrix on z=65 plane (front of fridge)
  const fTopL = isoP(100, 218, 65.5), cTopL = isoP(100, 134, 65.5);
  const txtMat = (p) => 'matrix(0.866,0.38,0,1,' + p[0].toFixed(1) + ',' + p[1].toFixed(1) + ')';
  inner += '<g pointer-events="none">' +
    '<text transform="' + txtMat(fTopL) + '" font-size="13" fill="#4a505c">冷冻</text>' +
    '<text transform="' + txtMat([fTopL[0], fTopL[1] + 22]) + '" font-size="22" font-weight="600" fill="#1b1c20">' + frozen.length + '</text>' +
    '<text transform="' + txtMat(cTopL) + '" font-size="13" fill="#4a505c">冷藏</text>' +
    '<text transform="' + txtMat([cTopL[0], cTopL[1] + 22]) + '" font-size="22" font-weight="600" fill="#1b1c20">' + chilled.length + '</text></g>';
  // Pendant lamps above black island, higher & clear of cabinets
  for (const lx of [106, 194]) {
    const p1 = isoP(lx, 470, 178), p2 = isoP(lx, 408, 178);
    inner += '<line x1="' + p1[0].toFixed(1) + '" y1="' + p1[1].toFixed(1) + '" x2="' + p2[0].toFixed(1) + '" y2="' + p2[1].toFixed(1) + '" stroke="#b0b6c2" stroke-width="1.6"/>';
    const a = isoP(lx - 11, 406, 178), b = isoP(lx + 11, 406, 178), c = isoP(lx + 18, 386, 178), d = isoP(lx - 18, 386, 178);
    inner += '<polygon points="' + ptsStr([a, b, c, d]) + '" fill="#1d1d22"/>';
  }
  const iPts = [[58,0,218],[244,0,218],[244,96,218],[58,96,218]].map(p => isoP(p[0], p[1], p[2]));
  const icx = (iPts[0][0] + iPts[2][0]) / 2, icy = (iPts[0][1] + iPts[2][1]) / 2 + 6;
  inner += '<text x="' + icx.toFixed(1) + '" y="' + icy.toFixed(1) + '" text-anchor="middle" font-size="14" font-weight="500" fill="#ffffff">台面 · ' + ambient.length + '</text>';

  let floorSvg = '';
  for (let gx = -200; gx <= 260; gx += 46) {
    const a = isoP(gx, 0, -24), b = isoP(gx, 0, 250);
    floorSvg += '<line x1="' + a[0].toFixed(1) + '" y1="' + a[1].toFixed(1) + '" x2="' + b[0].toFixed(1) + '" y2="' + b[1].toFixed(1) + '" stroke="#eaebf0" stroke-width="1"/>';
  }
  for (let gz = -20; gz <= 250; gz += 46) {
    const a = isoP(-205, 0, gz), b = isoP(265, 0, gz);
    floorSvg += '<line x1="' + a[0].toFixed(1) + '" y1="' + a[1].toFixed(1) + '" x2="' + b[0].toFixed(1) + '" y2="' + b[1].toFixed(1) + '" stroke="#eaebf0" stroke-width="1"/>';
  }
  const vbX = (isoBox2D.minX - 14).toFixed(1), vbY = (isoBox2D.minY - 16).toFixed(1);
  const vbW = (isoBox2D.maxX - isoBox2D.minX + 28).toFixed(1), vbH = (isoBox2D.maxY - isoBox2D.minY + 30).toFixed(1);
  const svg = '<div class="kitchen-svg-wrap' + (intro ? ' kitchen-cam-intro' : '') + '"><svg viewBox="' + vbX + ' ' + vbY + ' ' + vbW + ' ' + vbH + '" style="width:100%;height:auto;display:block;overflow:visible" xmlns="http://www.w3.org/2000/svg">' + floorSvg + inner + '</svg></div>';
  return '<div style="padding:16px 2px 0">' + svg + '</div>';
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
