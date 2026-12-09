'use strict';
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { createClient } = require('@libsql/client');

const PORT = process.env.PORT || 3000;

/* ---------- database (Turso / libSQL; a local file when no URL is set) ---------- */
if (process.env.VERCEL && !process.env.TURSO_DATABASE_URL) {
  throw new Error('Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in the Vercel project settings.');
}
const db = createClient({
  url: process.env.TURSO_DATABASE_URL || 'file:' + path.join(__dirname, 'fintrack.db'),
  authToken: process.env.TURSO_AUTH_TOKEN
});

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS transactions (
    id       TEXT PRIMARY KEY,
    type     TEXT NOT NULL CHECK (type IN ('income','expense')),
    amount   REAL NOT NULL CHECK (amount > 0),
    category TEXT NOT NULL,
    date     TEXT NOT NULL,
    note     TEXT NOT NULL DEFAULT ''
  )`,
  'CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(date)',
  `CREATE TABLE IF NOT EXISTS budgets (
    month    TEXT NOT NULL,
    category TEXT NOT NULL,
    amount   REAL NOT NULL CHECK (amount >= 0),
    PRIMARY KEY (month, category)
  )`
];

// Create tables once per server instance (also covers serverless cold starts).
let ready = null;
const init = () => ready || (ready = db.batch(SCHEMA, 'write').catch((e) => { ready = null; throw e; }));

// libSQL rows -> plain objects
const rows = (rs) => rs.rows.map((r) => Object.fromEntries(rs.columns.map((c) => [c, r[c]])));

/* ---------- validation ---------- */
const EXPENSE_CATS = ['Food', 'Rent', 'Transport', 'Shopping', 'Bills', 'Health', 'Entertainment', 'Other'];
const INCOME_CATS = ['Salary', 'Freelance', 'Investments', 'Gift', 'Other'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

function validDate(s) {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

/* ---------- app ---------- */
const app = express();
app.use(express.json({ limit: '20kb' }));
app.use('/api', async (req, res, next) => { await init(); next(); });
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/transactions', async (req, res) => {
  const rs = await db.execute('SELECT id, type, amount, category, date, note FROM transactions ORDER BY date DESC, rowid DESC');
  res.json(rows(rs));
});

app.post('/api/transactions', async (req, res) => {
  const b = req.body || {};
  if (b.type !== 'income' && b.type !== 'expense') throw bad('type must be income or expense');
  const amount = Number(b.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e9) throw bad('amount must be a positive number');
  const cats = b.type === 'income' ? INCOME_CATS : EXPENSE_CATS;
  if (!cats.includes(b.category)) throw bad('invalid category');
  if (!validDate(b.date)) throw bad('date must be YYYY-MM-DD');
  const note = typeof b.note === 'string' ? b.note.trim().slice(0, 60) : '';
  const tx = { id: crypto.randomUUID(), type: b.type, amount: Math.round(amount * 100) / 100,
    category: b.category, date: b.date, note };
  await db.execute({
    sql: 'INSERT INTO transactions (id, type, amount, category, date, note) VALUES (?, ?, ?, ?, ?, ?)',
    args: [tx.id, tx.type, tx.amount, tx.category, tx.date, tx.note]
  });
  res.status(201).json(tx);
});

app.delete('/api/transactions/:id', async (req, res) => {
  const r = await db.execute({ sql: 'DELETE FROM transactions WHERE id = ?', args: [req.params.id] });
  if (!r.rowsAffected) return res.status(404).json({ error: 'not found' });
  res.status(204).end();
});

// { "2026-12": { total: 30000, cats: { Food: 8000 } }, ... }
app.get('/api/budgets', async (req, res) => {
  const out = {};
  for (const r of rows(await db.execute('SELECT month, category, amount FROM budgets'))) {
    const m = out[r.month] = out[r.month] || { total: 0, cats: {} };
    if (r.category === '') m.total = r.amount; else m.cats[r.category] = r.amount;
  }
  res.json(out);
});

app.put('/api/budgets/:month', async (req, res) => {
  if (!MONTH_RE.test(req.params.month)) throw bad('month must be YYYY-MM');
  const b = req.body || {};
  const total = Number(b.total) || 0;
  if (total < 0 || total > 1e9) throw bad('invalid total');
  const cats = {};
  for (const [c, v] of Object.entries(b.cats || {})) {
    if (!EXPENSE_CATS.includes(c)) throw bad('invalid category: ' + c);
    const n = Number(v) || 0;
    if (n < 0 || n > 1e9) throw bad('invalid limit for ' + c);
    if (n > 0) cats[c] = n;
  }
  const month = req.params.month;
  const stmts = [{ sql: 'DELETE FROM budgets WHERE month = ?', args: [month] }];
  if (total > 0) stmts.push({ sql: 'INSERT INTO budgets (month, category, amount) VALUES (?, ?, ?)', args: [month, '', total] });
  for (const [c, n] of Object.entries(cats)) {
    stmts.push({ sql: 'INSERT INTO budgets (month, category, amount) VALUES (?, ?, ?)', args: [month, c, n] });
  }
  await db.batch(stmts, 'write'); // delete + inserts commit together
  res.json({ total, cats });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'not found' }));
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'invalid JSON' });
  if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: 'server error' });
});

if (require.main === module) {
  app.listen(PORT, () => console.log('FinTrack running at http://localhost:' + PORT));
}
module.exports = app;
