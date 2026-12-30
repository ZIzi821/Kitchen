const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { db } = require('./db');
const { CATALOG, matchFood } = require('./catalog');
const { SPICE_CATALOG, matchSpice, SPICE_PROMPT } = require('./spice-catalog');

const rootDir = path.join(__dirname, '..');
const envPath = path.join(rootDir, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !line.trim().startsWith('#')) {
      const val = m[2].replace(/^(['"])(.*)\1$/, '$2');
      if (process.env[m[1]] === undefined) process.env[m[1]] = val;
    }
  }
}

const PASSWORD = process.env.KITCHEN_PASSWORD || '';
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const DEEPSEEK_KEY = process.env.DEEPSEEK_API_KEY || '';
const PORT = Number(process.env.PORT || 18089);
const HOST = process.env.HOST || '127.0.0.1';
const TLS_PORT = Number(process.env.TLS_PORT || 0);
const TLS_HOST = process.env.TLS_HOST || '0.0.0.0';
const TLS_CERT = process.env.TLS_CERT || '/etc/kitchen/tls/cert.pem';
const TLS_KEY = process.env.TLS_KEY || '/etc/kitchen/tls/key.pem';
const loginFails = new Map();
const SESSION_DAYS = 30;
const publicDir = path.join(rootDir, 'public');

if (!PASSWORD) {
  console.error('KITCHEN_PASSWORD missing');
  process.exit(1);
}

function todayStr() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function addDays(dateStr, days) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + Number(days || 0));
  return d.toISOString().slice(0, 10);
}
function daysBetween(fromStr, toStr) {
  return Math.round((Date.parse(toStr + 'T00:00:00Z') - Date.parse(fromStr + 'T00:00:00Z')) / 86400000);
}
function safeEq(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}
function signSession(exp) {
  return crypto.createHmac('sha256', SESSION_SECRET).update('kitchen:' + exp).digest('hex');
}
function makeSessionToken() {
  const exp = Date.now() + SESSION_DAYS * 86400000;
  return exp + '.' + signSession(exp);
}
function verifySession(token) {
  if (!token || typeof token !== 'string') return false;
  const [expStr, sig] = token.split('.');
  const exp = Number(expStr);
  if (!exp || exp < Date.now() || !sig) return false;
  return safeEq(signSession(exp), sig);
}
function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) {
      try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch {}
    }
  }
  return out;
}
function isAuthed(req) {
  const cookies = parseCookies(req.headers.cookie);
  if (verifySession(cookies.kitchen_session)) return true;
  const auth = String(req.headers.authorization || '');
  if (auth.startsWith('Bearer ') && safeEq(auth.slice(7), SESSION_SECRET)) return true;
  return false;
}

const VALID_CATEGORIES = new Set(['meat', 'veg', 'dairy', 'fruit', 'other']);
const VALID_LOCATIONS = new Set(['chilled', 'frozen', 'ambient']);
const DEFAULT_SHELF = { chilled: 4, frozen: 30, ambient: 14 };

function cleanText(s, max = 200) {
  return String(s == null ? '' : s).replace(/[。]/g, '').replace(/[\r\n]+/g, ' ').trim().slice(0, max);
}
function cleanSteps(s) {
  return String(s == null ? '' : s)
    .split(/\r?\n/)
    .map(l => l.replace(/。/g, '').replace(/\s+$/, '').trim())
    .filter(Boolean)
    .slice(0, 30)
    .join('\n');
}
function normalizeCategory(c) {
  const v = String(c || '').toLowerCase();
  if (VALID_CATEGORIES.has(v)) return v;
  if (/肉|meat|beef|pork|chicken|牛|羊|鸡|鸭|鹅|鱼|虾|蟹|排骨|肠/.test(v)) return 'meat';
  if (/菜|veg/.test(v)) return 'veg';
  if (/奶|蛋|dairy|egg|milk|黄油|芝士|乳酪/.test(v)) return 'dairy';
  if (/果|fruit|苹果|香蕉|橙|梨|桃|莓|葡萄/.test(v)) return 'fruit';
  return 'other';
}
function normalizeLocation(l) {
  const v = String(l || '').toLowerCase();
  if (VALID_LOCATIONS.has(v)) return v;
  if (/冷冻|freez/.test(v)) return 'frozen';
  if (/常温|ambient|pantry|room/.test(v)) return 'ambient';
  return 'chilled';
}
function normalizeItem(raw, today = todayStr()) {
  let nameEn = cleanText(raw.name_en || '', 80);
  let nameZh = cleanText(raw.name_zh || '', 40);
  const nm = cleanText(raw.name || raw.title || '', 80);
  if (!nameEn && !nameZh && nm) {
    if (/[\u4e00-\u9fa5]/.test(nm)) nameZh = nm; else nameEn = nm;
  }
  const hit = matchFood(nameZh || nameEn || nm);
  if (hit) {
    if (!nameEn) nameEn = hit.name_en;
    if (!nameZh) nameZh = hit.name_zh;
  }
  if (!nameEn) nameEn = nameZh;
  const location = (raw.location !== undefined && raw.location !== '') ? normalizeLocation(raw.location) : (hit ? hit.location : 'chilled');
  const shelf = raw.shelf_days !== undefined && raw.shelf_days !== '' ? Number(raw.shelf_days) : (hit ? hit.shelf_days : null);
  const placed = /^\d{4}-\d{2}-\d{2}$/.test(raw.placed_at || '') ? raw.placed_at : today;
  let expires = /^\d{4}-\d{2}-\d{2}$/.test(raw.expires_at || '') ? raw.expires_at : null;
  if (!expires) expires = addDays(placed, shelf !== null && Number.isFinite(shelf) ? shelf : DEFAULT_SHELF[location]);
  const qty = Number(raw.quantity);
  const category = raw.category ? normalizeCategory(raw.category) : (hit ? hit.category : normalizeCategory(nameEn + ' ' + nameZh));
  const unit = cleanText(raw.unit || '', 16) || (hit ? hit.unit : '');
  return { name_en: nameEn, name_zh: nameZh, category, location, quantity: Number.isFinite(qty) && qty > 0 ? qty : 1, unit, placed_at: placed, expires_at: expires };
}
function normalizeIngredients(input) {
  let arr = input;
  if (typeof input === 'string') {
    arr = input.split(/[\n,，、;；]+/).map(s => s.trim()).filter(Boolean).map(s => ({ name: s }));
  }
  if (!Array.isArray(arr)) return [];
  return arr.map(x => {
    if (typeof x === 'string') return { name: cleanText(x, 60) };
    if (x && typeof x === 'object') {
      const qty = Number(x.qty ?? x.quantity);
      return { name: cleanText(x.name || x.name_en || '', 60), ...(Number.isFinite(qty) && qty > 0 ? { qty } : {}), ...(x.unit ? { unit: cleanText(x.unit, 12) } : {}) };
    }
    return null;
  }).filter(x => x && x.name).slice(0, 40);
}
function normalizeStringList(input) {
  let arr = input;
  if (typeof arr === 'string') arr = arr.split(/[\n,，、;；]+/);
  if (!Array.isArray(arr)) return [];
  return arr.map(s => cleanText(s, 50)).filter(Boolean).slice(0, 40);
}
function normName(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5 ]/g, ' ').replace(/\s+/g, ' ').trim();
}
function singular(w) {
  if (w.endsWith('ies') && w.length > 3) return w.slice(0, -3) + 'y';
  if (w.endsWith('oes') && w.length > 3) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss') && w.length > 2) return w.slice(0, -1);
  return w;
}
function normKey(s) {
  return normName(s).split(' ').map(singular).join(' ');
}
function namesMatch(itemRow, target) {
  const t = normKey(target);
  if (!t) return false;
  const en = normKey(itemRow.name_en);
  const zh = normName(itemRow.name_zh).replace(/\s+/g, '');
  if (en === t || (zh && zh === normName(target).replace(/\s+/g, ''))) return true;
  if (en && t) {
    if (en.length >= 3 && t.startsWith(en + ' ')) return true;
    if (t.length >= 4 && en.startsWith(t + ' ')) return true;
  }
  return false;
}
function spiceSatisfied(spiceRows, name) {
  const t = normKey(name);
  const targetZh = normName(name).replace(/\s+/g, '');
  const found = spiceRows.find(s => s.enabled && (normKey(s.name_en) === t || (targetZh && normName(s.name_zh).replace(/\s+/g, '') === targetZh)));
  return !!found && found.status !== 'Out';
}
function decorateItems(rows, today = todayStr()) {
  return rows.map(r => ({ ...r, days_left: daysBetween(today, r.expires_at) }))
    .sort((a, b) => a.days_left - b.days_left || a.expires_at.localeCompare(b.expires_at) || a.id - b.id);
}
function computeMatches(recipeRows, itemRows, spiceRows, today = todayStr()) {
  const items = decorateItems(itemRows.filter(i => i.quantity > 0), today);
  const groups = { ready: [], almost: [], clear: [] };
  for (const r of recipeRows) {
    const ings = JSON.parse(r.ingredients || '[]');
    const sps = JSON.parse(r.spices || '[]');
    const missingIng = [];
    const matchedExp = [];
    for (const ing of ings) {
      const found = items.filter(i => namesMatch(i, ing.name));
      if (found.length === 0) missingIng.push(ing.name);
      else {
        const best = found.reduce((a, b) => (a.days_left <= b.days_left ? a : b));
        if (best.days_left <= 3) matchedExp.push({ name: best.name_en || best.name_zh, days_left: best.days_left });
      }
    }
    const missingSpice = sps.filter(s => !spiceSatisfied(spiceRows, s));
    const card = {
      id: r.id, title: r.title, title_zh: r.title_zh, ingredients: ings, spices: sps,
      steps: r.steps, minutes: r.minutes, source: r.source, xhs_query: r.xhs_query || r.title,
      missing: [...missingIng, ...missingSpice], missing_ingredients: missingIng, missing_spices: missingSpice,
      expiring_used: matchedExp
    };
    if (missingIng.length === 0 && missingSpice.length === 0) groups.ready.push(card);
    else if (missingIng.length + missingSpice.length <= 2) groups.almost.push(card);
    if (matchedExp.length > 0) groups.clear.push(card);
  }
  const expScore = c => c.expiring_used.reduce((min, e) => Math.min(min, e.days_left), 999);
  groups.clear.sort((a, b) => expScore(a) - expScore(b) || a.missing.length - b.missing.length);
  return groups;
}
function getAllData() {
  const today = todayStr();
  const itemRows = db.prepare('SELECT * FROM items').all();
  const spiceRows = db.prepare('SELECT * FROM spices ORDER BY enabled DESC, sort ASC, id ASC').all();
  const recipeRows = db.prepare("SELECT * FROM recipes ORDER BY CASE WHEN source = 'ai' THEN 0 ELSE 1 END, id DESC").all();
  return {
    today,
    items: decorateItems(itemRows, today),
    spices: spiceRows.map(s => ({ ...s, enabled: !!s.enabled })),
    recipes: recipeRows.map(r => ({ ...r, ingredients: JSON.parse(r.ingredients || '[]'), spices: JSON.parse(r.spices || '[]') })),
    matches: computeMatches(recipeRows, itemRows, spiceRows, today)
  };
}

async function callDeepSeek(messages, timeoutMs = 45000) {
  if (!DEEPSEEK_KEY) {
    const err = new Error('NO_KEY');
    err.code = 'NO_KEY';
    throw err;
  }
  const resp = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + DEEPSEEK_KEY },
    body: JSON.stringify({
      model: 'deepseek-chat',
      messages,
      temperature: 0.3,
      response_format: { type: 'json_object' }
    }),
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!resp.ok) {
    const t = await resp.text().catch(() => '');
    console.error('DeepSeek error', resp.status, t.slice(0, 300));
    throw new Error('AI_HTTP_' + resp.status);
  }
  const data = await resp.json();
  const content = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (!content) throw new Error('AI_EMPTY');
  return extractJson(content);
}
function extractJson(text) {
  let s = String(text || '').trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try { return JSON.parse(s); } catch {}
  const a = s.indexOf('[');
  const b = s.lastIndexOf(']');
  if (a >= 0 && b > a) {
    try { return JSON.parse(s.slice(a, b + 1)); } catch {}
  }
  const o = s.indexOf('{');
  const p = s.lastIndexOf('}');
  if (o >= 0 && p > o) {
    try { return JSON.parse(s.slice(o, p + 1)); } catch {}
  }
  throw new Error('BAD_JSON');
}

function toItemArray(parsed) {
  if (Array.isArray(parsed)) return parsed;
  if (parsed && Array.isArray(parsed.items)) return parsed.items;
  if (parsed && Array.isArray(parsed.ingredients)) return parsed.ingredients;
  return null;
}

const IMPORT_PROMPT = [
  'Recognize the food ingredients from my photo',
  'Output ONLY a strict JSON array with no markdown and no extra words',
  'Each item has ONLY these fields:',
  'name (food name in Chinese or English, e.g. "猪肉" or "Chicken Breast"), quantity (number), unit (like g, kg, ml, L, pcs, bag), location (one of chilled, frozen, ambient: chilled=refrigerated, frozen=freezer, ambient=room temperature), shelf_days (integer days until expiry from today, estimate from food type if unsure)',
  'Example: [{"name":"鸡腿肉","quantity":500,"unit":"g","location":"chilled","shelf_days":4},{"name":"Butter","quantity":200,"unit":"g","location":"chilled","shelf_days":45}]'
].join('\n');

const insertItemStmt = db.prepare('INSERT INTO items (name_en, name_zh, category, location, quantity, unit, placed_at, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
function insertItem(raw) {
  const it = normalizeItem(raw);
  if (!it.name_en) return null;
  const now = Date.now();
  const info = insertItemStmt.run(it.name_en, it.name_zh, it.category, it.location, it.quantity, it.unit, it.placed_at, it.expires_at, now, now);
  return Number(info.lastInsertRowid);
}

async function generateRecipes() {
  const today = todayStr();
  const items = decorateItems(db.prepare('SELECT * FROM items WHERE quantity > 0').all(), today).slice(0, 12);
  const spices = db.prepare("SELECT name_en FROM spices WHERE enabled = 1 AND status IN ('OK', 'Low')").all().map(s => s.name_en);
  const promptPayload = {
    expiring_ingredients: items.map(i => ({ name_en: i.name_en, name_zh: i.name_zh, days_left: i.days_left, quantity: i.quantity, unit: i.unit })),
    available_spices: spices
  };
  const result = await callDeepSeek([
    { role: 'system', content: 'You are a concise home cooking assistant. Create 4 realistic Chinese home-style recipes that prioritize using the soonest expiring ingredients and the available spices. Return strict JSON object {"recipes":[{"title":"English title","title_zh":"菜名","ingredients":[{"name":"ingredient english name","qty":200,"unit":"g"}],"spices":["Soy Sauce"],"steps":"step one\nstep two\nstep three","minutes":20,"xhs_query":"小红书搜索关键词"}]} Rules: ingredient names lowercase simple English matching the input ingredient names, steps plain short text one step per line with no periods, xhs_query short Chinese search phrase without brand noise.' },
    { role: 'user', content: JSON.stringify(promptPayload) }
  ]);
  const arr = Array.isArray(result) ? result : result.recipes;
  if (!Array.isArray(arr)) throw new Error('AI_BAD_SHAPE');
  const created = [];
  for (const r of arr.slice(0, 6)) {
    const title = cleanText(r.title || r.title_zh, 80);
    if (!title) continue;
    const ings = normalizeIngredients(r.ingredients);
    const sps = normalizeStringList(r.spices);
    const tz = cleanText(r.title_zh, 60);
    const info = db.prepare("INSERT INTO recipes (title, title_zh, ingredients, spices, steps, minutes, source, xhs_query, created_at) VALUES (?, ?, ?, ?, ?, ?, 'ai', ?, ?)")
      .run(title, tz, JSON.stringify(ings), JSON.stringify(sps), cleanSteps(r.steps), Number(r.minutes) || 20, cleanText(r.xhs_query || r.title_zh || title, 80), Date.now());
    created.push({ id: Number(info.lastInsertRowid), title, title_zh: tz });
  }
  if (created.length === 0) throw new Error('AI_EMPTY');
  return created;
}

async function handleApi(req, res, url) {
  const method = req.method;
  const pathname = url.pathname;
  const send = (status, obj, headers = {}) => {
    const body = JSON.stringify(obj);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
    res.end(body);
  };
  const readBody = async () => {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 2 * 1024 * 1024) throw new Error('TOO_LARGE');
      chunks.push(chunk);
    }
    if (!chunks.length) return {};
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  };

  if (pathname === '/api/login' && method === 'POST') {
    const ip = req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const rec = loginFails.get(ip);
    if (rec && rec.resetAt > now && rec.count >= 10) return send(429, { error: '稍后再试' });
    const body = await readBody();
    if (!safeEq(body.password || '', PASSWORD)) {
      const cur = rec && rec.resetAt > now ? rec : { count: 0, resetAt: now + 10 * 60 * 1000 };
      cur.count += 1;
      loginFails.set(ip, cur);
      return send(401, { error: '密码错误' });
    }
    loginFails.delete(ip);
    const secure = (req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https') ? '; Secure' : '';
    return send(200, { ok: true }, {
      'Set-Cookie': `kitchen_session=${makeSessionToken()}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure}`
    });
  }

  if (pathname === '/api/voice/expiring' && method === 'GET') {
    if (!isAuthed(req)) return send(401, { error: 'UNAUTHORIZED' });
    const today = todayStr();
    const rows = decorateItems(db.prepare('SELECT * FROM items').all(), today).filter(i => i.days_left <= 3);
    if (rows.length === 0) return send(200, { text: '冰箱里没有三天内过期的食材', count: 0, items: [] });
    const parts = rows.slice(0, 10).map(i => `${i.name_zh || i.name_en}${i.days_left < 0 ? '已过期' : i.days_left === 0 ? '今天到期' : i.days_left + '天后到期'}`);
    return send(200, { text: '三天内需要留意的食材有 ' + parts.join('，'), count: rows.length, items: rows.map(i => ({ name_en: i.name_en, name_zh: i.name_zh, days_left: i.days_left })) });
  }
  if (pathname === '/api/voice/generate' && method === 'POST') {
    if (!isAuthed(req)) return send(401, { error: 'UNAUTHORIZED' });
    try {
      const created = await generateRecipes();
      return send(200, { text: `已生成${created.length}道推荐菜谱，打开 App 即可查看`, count: created.length, ids: created.map(c => c.id) });
    } catch (e) {
      return send(e.code === 'NO_KEY' ? 503 : 502, { error: e.code === 'NO_KEY' ? 'NO_KEY' : 'AI_FAIL' });
    }
  }

  if (pathname.startsWith('/api/')) {
    if (!isAuthed(req)) return send(401, { error: 'UNAUTHORIZED' });
  }

  if (pathname === '/api/logout' && method === 'POST') {
    return send(200, { ok: true }, { 'Set-Cookie': 'kitchen_session=; HttpOnly; Path=/; Max-Age=0' });
  }
  if (pathname === '/api/me' && method === 'GET') return send(200, { ok: true });
  if (pathname === '/api/prompt' && method === 'GET') return send(200, { prompt: IMPORT_PROMPT, spicePrompt: SPICE_PROMPT });
  if (pathname === '/api/catalog' && method === 'GET') return send(200, { catalog: CATALOG });
  if (pathname === '/api/bootstrap' && method === 'GET') return send(200, getAllData());
  if (pathname === '/api/items' && method === 'POST') {
    const body = await readBody();
    const list = Array.isArray(body) ? body : Array.isArray(body.items) ? body.items : [body];
    const ids = [];
    for (const raw of list) {
      const id = insertItem(raw);
      if (id) ids.push(id);
    }
    return send(200, { ok: true, ids, data: getAllData() });
  }
  const itemMatch = pathname.match(/^\/api\/items\/(\d+)$/);
  if (itemMatch && method === 'PATCH') {
    const id = Number(itemMatch[1]);
    const old = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
    if (!old) return send(404, { error: 'NOT_FOUND' });
    const b = await readBody();
    const merged = { ...old, ...b };
    if (b.quantity !== undefined && Number(b.quantity) <= 0) {
      db.prepare('DELETE FROM items WHERE id = ?').run(id);
      return send(200, { ok: true, deleted: true, data: getAllData() });
    }
    const location = b.location !== undefined ? normalizeLocation(b.location) : old.location;
    let expires = b.expires_at || old.expires_at;
    if (b.shelf_days !== undefined && b.shelf_days !== '') {
      const base = b.placed_at || old.placed_at || todayStr();
      expires = addDays(base, Number(b.shelf_days));
    }
    db.prepare('UPDATE items SET name_en=?, name_zh=?, category=?, location=?, quantity=?, unit=?, placed_at=?, expires_at=?, updated_at=? WHERE id=?')
      .run(cleanText(merged.name_en, 80) || cleanText(merged.name_zh, 40) || old.name_en, cleanText(merged.name_zh, 40), normalizeCategory(merged.category), location,
        Number(merged.quantity) || 1, cleanText(merged.unit, 16), merged.placed_at, expires, Date.now(), id);
    return send(200, { ok: true, data: getAllData() });
  }
  if (itemMatch && method === 'DELETE') {
    db.prepare('DELETE FROM items WHERE id = ?').run(Number(itemMatch[1]));
    return send(200, { ok: true, data: getAllData() });
  }
  const spiceMatch = pathname.match(/^\/api\/spices\/(\d+)$/);
  if (spiceMatch && method === 'PATCH') {
    const id = Number(spiceMatch[1]);
    const s = db.prepare('SELECT * FROM spices WHERE id = ?').get(id);
    if (!s) return send(404, { error: 'NOT_FOUND' });
    const b = await readBody();
    const status = ['OK', 'Low', 'Out'].includes(b.status) ? b.status : s.status;
    const enabled = b.enabled !== undefined ? (b.enabled ? 1 : 0) : s.enabled;
    const kind = ['bottle', 'shaker'].includes(b.kind) ? b.kind : s.kind;
    const nameEn = b.name_en !== undefined ? (cleanText(b.name_en, 50) || s.name_en) : s.name_en;
    const nameZh = b.name_zh !== undefined ? cleanText(b.name_zh, 30) : (s.name_zh || '');
    const clash = db.prepare('SELECT id FROM spices WHERE lower(name_en) = lower(?) AND id != ?').get(nameEn, id);
    if (clash) return send(400, { error: '名字已存在' });
    db.prepare('UPDATE spices SET status = ?, enabled = ?, kind = ?, name_en = ?, name_zh = ? WHERE id = ?').run(status, enabled, kind, nameEn, nameZh, id);
    if (nameEn !== s.name_en) {
      const recipes = db.prepare('SELECT id, spices FROM recipes').all();
      for (const r of recipes) {
        const list = JSON.parse(r.spices || '[]');
        if (list.includes(s.name_en)) {
          const next = [...new Set(list.map(x => x === s.name_en ? nameEn : x))];
          db.prepare('UPDATE recipes SET spices = ? WHERE id = ?').run(JSON.stringify(next), r.id);
        }
      }
    }
    return send(200, { ok: true, data: getAllData() });
  }
  if (spiceMatch && method === 'DELETE') {
    const id = Number(spiceMatch[1]);
    const s = db.prepare('SELECT * FROM spices WHERE id = ?').get(id);
    if (!s) return send(404, { error: 'NOT_FOUND' });
    db.prepare('DELETE FROM spices WHERE id = ?').run(id);
    const recipes = db.prepare('SELECT id, spices FROM recipes').all();
    for (const r of recipes) {
      const list = JSON.parse(r.spices || '[]');
      if (list.includes(s.name_en)) {
        db.prepare('UPDATE recipes SET spices = ? WHERE id = ?').run(JSON.stringify(list.filter(x => x !== s.name_en)), r.id);
      }
    }
    return send(200, { ok: true, data: getAllData() });
  }
  if (pathname === '/api/spices' && method === 'POST') {
    const b = await readBody();
    const list = Array.isArray(b) ? b : Array.isArray(b.items) ? b.items : [b];
    let added = 0;
    for (const item of list.slice(0, 100)) {
      const rawObj = typeof item === 'string' ? { name: item } : (item || {});
      const rawName = cleanText(rawObj.name || rawObj.name_en || rawObj.name_zh || '', 50);
      if (!rawName) continue;
      const hit = matchSpice(rawName) || (rawObj.name_zh ? matchSpice(rawObj.name_zh) : null);
      const hasCn = /[一-龥]/.test(rawName);
      const nameEn = hit ? hit.name_en : cleanText(rawObj.name_en || rawName, 50);
      const nameZh = cleanText(rawObj.name_zh || '', 30) || (hit ? (hasCn ? rawName : hit.name_zh) : '');
      const kind = ['bottle', 'shaker'].includes(rawObj.kind) ? rawObj.kind : (hit ? hit.kind : (/酱|油|醋|酒|汁|露/.test(nameZh || nameEn) ? 'bottle' : 'shaker'));
      const ex = db.prepare('SELECT id FROM spices WHERE lower(name_en) = lower(?)').get(nameEn)
        || (nameZh ? db.prepare("SELECT id FROM spices WHERE name_zh = ? AND name_zh != ''").get(nameZh) : null);
      if (ex) {
        db.prepare('UPDATE spices SET enabled = 1 WHERE id = ?').run(ex.id);
      } else {
        db.prepare('INSERT INTO spices (name_en, name_zh, status, kind, enabled, sort) VALUES (?, ?, ?, ?, 1, 999)').run(nameEn, nameZh, 'OK', kind);
      }
      added++;
    }
    if (!added) return send(400, { error: 'EMPTY' });
    return send(200, { ok: true, data: getAllData() });
  }

  if (pathname === '/api/recipes' && method === 'POST') {
    const b = await readBody();
    const title = cleanText(b.title, 80);
    if (!title) return send(400, { error: 'EMPTY' });
    const ings = normalizeIngredients(b.ingredients);
    const sps = normalizeStringList(b.spices);
    const info = db.prepare("INSERT INTO recipes (title, title_zh, ingredients, spices, steps, minutes, source, xhs_query, created_at) VALUES (?, ?, ?, ?, ?, ?, 'custom', ?, ?)")
      .run(title, cleanText(b.title_zh, 60), JSON.stringify(ings), JSON.stringify(sps), cleanSteps(b.steps), Number(b.minutes) || 15, cleanText(b.xhs_query || title, 80), Date.now());
    return send(200, { ok: true, id: Number(info.lastInsertRowid), data: getAllData() });
  }
  const recipeMatch = pathname.match(/^\/api\/recipes\/(\d+)$/);
  if (recipeMatch && method === 'PATCH') {
    const id = Number(recipeMatch[1]);
    const old = db.prepare('SELECT * FROM recipes WHERE id = ?').get(id);
    if (!old) return send(404, { error: 'NOT_FOUND' });
    const b = await readBody();
    const title = b.title !== undefined ? cleanText(b.title, 80) : old.title;
    const ings = b.ingredients !== undefined ? normalizeIngredients(b.ingredients) : JSON.parse(old.ingredients);
    const sps = b.spices !== undefined ? normalizeStringList(b.spices) : JSON.parse(old.spices);
    db.prepare('UPDATE recipes SET title=?, title_zh=?, ingredients=?, spices=?, steps=?, minutes=?, xhs_query=?, source=? WHERE id=?')
      .run(title || old.title, b.title_zh !== undefined ? cleanText(b.title_zh, 60) : old.title_zh, JSON.stringify(ings), JSON.stringify(sps),
        b.steps !== undefined ? cleanSteps(b.steps) : old.steps, Number(b.minutes ?? old.minutes) || 15, cleanText(b.xhs_query !== undefined ? b.xhs_query : old.xhs_query, 80), (b.source === 'custom' ? 'custom' : old.source), id);
    return send(200, { ok: true, data: getAllData() });
  }
  if (recipeMatch && method === 'DELETE') {
    db.prepare('DELETE FROM recipes WHERE id = ?').run(Number(recipeMatch[1]));
    return send(200, { ok: true, data: getAllData() });
  }

  if (pathname === '/api/import/parse' && method === 'POST') {
    const b = await readBody();
    const text = String(b.text || '').trim();
    if (b.mode === 'spices') {
      if (!text) return send(400, { error: 'EMPTY' });
      const toSpArr = p => Array.isArray(p) ? p : (p && Array.isArray(p.spices) ? p.spices : (p && Array.isArray(p.items) ? p.items : null));
      let rawList = null;
      try { rawList = toSpArr(extractJson(text)); } catch {}
      if (!rawList) {
        try {
          const aiJson = await callDeepSeek([
            { role: 'system', content: 'Convert seasoning names from user text into strict JSON {"spices":[{"name":"name"}]}. Output JSON only.' },
            { role: 'user', content: text.slice(0, 12000) }
          ]);
          rawList = toSpArr(aiJson);
        } catch (e) {
          return send(e.code === 'NO_KEY' ? 400 : 502, { error: e.code === 'NO_KEY' ? '请粘贴 JSON' : '解析失败' });
        }
      }
      if (!Array.isArray(rawList)) return send(400, { error: '格式不对' });
      const seen = new Set();
      const items = [];
      for (const raw of rawList.slice(0, 120)) {
        const s = typeof raw === 'string' ? raw : String((raw && (raw.name || raw.name_zh || raw.name_en)) || '').trim();
        if (!s) continue;
        const hit = matchSpice(s);
        const nameEn = hit ? hit.name_en : cleanText(s, 50);
        if (!nameEn || seen.has(nameEn.toLowerCase())) continue;
        seen.add(nameEn.toLowerCase());
        const hasCn = /[一-龥]/.test(s);
        items.push({ name_en: nameEn, name_zh: hit ? (hasCn ? s : hit.name_zh) : '', kind: hit ? hit.kind : (/酱|油|醋|酒|汁|露/.test(s) ? 'bottle' : 'shaker') });
      }
      return send(200, { ok: true, mode: 'spices', items, prompt: SPICE_PROMPT });
    }
    if (!text) return send(400, { error: 'EMPTY' });
    let arr = null;
    try { arr = toItemArray(extractJson(text)); } catch {}
    if (!arr) {
      try {
        const aiJson = await callDeepSeek([
          { role: 'system', content: 'Convert the user text of food ingredients into a strict JSON object {"items":[...]} where each item has name (Chinese or English food name), quantity (number), unit, location (chilled, frozen, ambient), shelf_days (integer days). Output JSON only.' },
          { role: 'user', content: text.slice(0, 12000) }
        ]);
        arr = toItemArray(aiJson);
      } catch (e) {
        return send(e.code === 'NO_KEY' ? 400 : 502, { error: e.code === 'NO_KEY' ? '请粘贴 JSON' : '解析失败' });
      }
    }
    if (!arr || !Array.isArray(arr)) return send(400, { error: '格式不对' });
    const today = todayStr();
    const items = arr.map(x => normalizeItem(x, today)).filter(x => x.name_en).slice(0, 60);
    return send(200, { ok: true, items, prompt: IMPORT_PROMPT });
  }

  if (pathname === '/api/recipes/generate' && method === 'POST') {
    try {
      const created = await generateRecipes();
      return send(200, { ok: true, count: created.length, recipes: created, data: getAllData() });
    } catch (e) {
      const msg = e.code === 'NO_KEY' ? '未配置 Key' : '生成失败';
      return send(e.code === 'NO_KEY' ? 503 : 502, { error: msg });
    }
  }
  return send(404, { error: 'NOT_FOUND' });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const filePath = path.normalize(path.join(publicDir, rel));
  if (!filePath.startsWith(publicDir)) { res.writeHead(403); res.end(); return; }
  fs.readFile(filePath, (err, content) => {
    if (err) {
      if (req.method === 'GET' && !path.extname(rel)) {
        fs.readFile(path.join(publicDir, 'index.html'), (e2, html) => {
          if (e2) { res.writeHead(404); res.end(); return; }
          res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
          res.end(html);
        });
        return;
      }
      res.writeHead(404); res.end();
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const cache = ext === '.html' || ext === '.js' || ext === '.css' ? 'no-cache' : 'public, max-age=3600';
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': cache,
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY'
    });
    res.end(content);
  });
}

async function onRequest(req, res) {
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch { res.writeHead(400); res.end(); return; }
  try {
    if (url.pathname.startsWith('/api/')) await handleApi(req, res, url);
    else if (req.method === 'GET' || req.method === 'HEAD') serveStatic(req, res, url);
    else { res.writeHead(405); res.end(); }
  } catch (e) {
    console.error('request error', req.method, url.pathname, e.message);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: '服务器开小差' }));
    }
  }
}

const ensureSpicePresets = () => {
  try {
    const rows = db.prepare('SELECT name_en, name_zh FROM spices').all();
    const hasEn = new Set(rows.map(r => String(r.name_en).toLowerCase()));
    const hasZh = new Set(rows.map(r => r.name_zh).filter(Boolean));
    const ins = db.prepare("INSERT INTO spices (name_en, name_zh, status, kind, enabled, sort) VALUES (?, ?, 'OK', ?, 0, ?)");
    SPICE_CATALOG.forEach((s, i) => {
      if (hasEn.has(s.en.toLowerCase()) || (s.zh && hasZh.has(s.zh))) return;
      ins.run(s.en, s.zh, s.kind, 1000 + i);
    });
  } catch (e) { console.error('spice preset seed failed:', e.message); }
};
ensureSpicePresets();

const server = http.createServer(onRequest);
server.on('error', err => {
  console.error('listen error:', err.message);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log('Kitchen listening on http://' + HOST + ':' + PORT);
});

if (TLS_PORT > 0 && fs.existsSync(TLS_CERT) && fs.existsSync(TLS_KEY)) {
  const readTls = () => ({ key: fs.readFileSync(TLS_KEY), cert: fs.readFileSync(TLS_CERT) });
  const tlsServer = https.createServer(readTls(), onRequest);
  tlsServer.on('error', err => console.error('tls listen error:', err.message));
  tlsServer.listen(TLS_PORT, TLS_HOST, () => {
    console.log('Kitchen listening on https://' + TLS_HOST + ':' + TLS_PORT);
  });
  let reloading = false;
  fs.watchFile(TLS_CERT, { interval: 60000 }, () => {
    if (reloading) return;
    reloading = true;
    try { tlsServer.setSecureContext(readTls()); console.log('TLS certificate reloaded'); }
    catch (e) { console.error('TLS reload failed:', e.message); }
    finally { setTimeout(() => { reloading = false; }, 1000); }
  });
}

server.on('error', err => {
  console.error('listen error:', err.message);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log('Kitchen listening on http://' + HOST + ':' + PORT);
});
