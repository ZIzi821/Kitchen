const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');

const dataDir = path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(path.join(dataDir, 'kitchen.db'));

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name_en TEXT NOT NULL,
  name_zh TEXT DEFAULT '',
  category TEXT DEFAULT 'other',
  location TEXT DEFAULT 'chilled',
  quantity REAL DEFAULT 1,
  unit TEXT DEFAULT '',
  placed_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_items_expires ON items(expires_at);
CREATE TABLE IF NOT EXISTS spices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name_en TEXT NOT NULL UNIQUE,
  name_zh TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'OK',
  kind TEXT NOT NULL DEFAULT 'shaker',
  enabled INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS recipes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  title_zh TEXT DEFAULT '',
  ingredients TEXT NOT NULL DEFAULT '[]',
  spices TEXT NOT NULL DEFAULT '[]',
  steps TEXT DEFAULT '',
  minutes INTEGER DEFAULT 15,
  source TEXT DEFAULT 'custom',
  xhs_query TEXT DEFAULT '',
  created_at INTEGER NOT NULL
);
`);

const spiceCols = db.prepare('PRAGMA table_info(spices)').all().map(c => c.name);
if (!spiceCols.includes('kind')) {
  db.exec("ALTER TABLE spices ADD COLUMN kind TEXT NOT NULL DEFAULT 'shaker'");
  db.exec("UPDATE spices SET kind = 'bottle' WHERE name_en IN ('Soy Sauce','Dark Soy Sauce','Vinegar','Oyster Sauce','Sesame Oil','Cooking Wine','Chili Oil','Honey','Ketchup','Rice Vinegar')");
}

const DEFAULT_SPICES = [
  ['Salt', '盐'], ['Sugar', '糖'], ['Soy Sauce', '生抽'], ['Dark Soy Sauce', '老抽'],
  ['Vinegar', '醋'], ['Oyster Sauce', '蚝油'], ['Sesame Oil', '香油'], ['Cooking Wine', '料酒'],
  ['Cornstarch', '淀粉'], ['Doubanjiang', '豆瓣酱'], ['Chili Oil', '辣椒油'], ['Sichuan Pepper', '花椒'],
  ['Black Pepper', '黑胡椒'], ['Garlic Powder', '蒜粉'], ['Five Spice', '五香粉'], ['Cumin', '孜然'],
  ['Curry Powder', '咖喱粉'], ['Honey', '蜂蜜'], ['Ketchup', '番茄酱'], ['Sesame Paste', '芝麻酱'],
  ['Rice Vinegar', '米醋'], ['Chili Bean Paste', '辣酱'], ['Mirin', '味淋'], ['Bay Leaf', '香叶']
];

const spiceCount = db.prepare('SELECT COUNT(*) AS c FROM spices').get().c;
if (spiceCount === 0) {
  const insert = db.prepare('INSERT INTO spices (name_en, name_zh, status, kind, enabled, sort) VALUES (?, ?, ?, ?, ?, ?)');
  const bottleSet = new Set(['Soy Sauce', 'Dark Soy Sauce', 'Vinegar', 'Oyster Sauce', 'Sesame Oil', 'Cooking Wine', 'Chili Oil', 'Honey', 'Ketchup', 'Rice Vinegar']);
  const enabledPreset = new Set(['Salt', 'Sugar', 'Soy Sauce', 'Vinegar', 'Oyster Sauce', 'Sesame Oil', 'Cooking Wine', 'Cornstarch']);
  DEFAULT_SPICES.forEach(([en, zh], i) => {
    insert.run(en, zh, 'OK', bottleSet.has(en) ? 'bottle' : 'shaker', enabledPreset.has(en) ? 1 : 0, i);
  });
}

module.exports = { db, DEFAULT_SPICES };
