// db.js
// Sets up a local SQLite database file called water.db
// SQLite needs no separate server install - it's just a file on disk.
// That's why we're using it today instead of MySQL/PostgreSQL: zero setup time.

const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./water.db');

db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS users (
    user_id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    category TEXT
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS water_allocation (
    allocation_id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    monthly_quota_litres REAL,
    effective_month TEXT
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS water_usage (
    usage_id INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id TEXT,
    user_id INTEGER,
    litres_used REAL,
    timestamp TEXT
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS bills (
    bill_id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    month TEXT,
    quota_litres REAL,
    total_used_litres REAL,
    excess_litres REAL,
    amount_due REAL,
    status TEXT DEFAULT 'Pending',
    generated_at TEXT
  )`);

  // Seed one demo user + quota so you don't have to create it manually today.
  db.get(`SELECT COUNT(*) AS count FROM users`, (err, row) => {
    if (row && row.count === 0) {
      db.run(`INSERT INTO users (user_id, name, category) VALUES (1, 'Demo House', 'House')`);
      const currentMonth = new Date().toISOString().slice(0, 7); // "YYYY-MM"
      db.run(`INSERT INTO water_allocation (user_id, monthly_quota_litres, effective_month) VALUES (1, 50, ?)`, [currentMonth]);
      console.log('Seeded demo user_id=1 with a 50 litre quota (scaled down for today\'s testing).');
    }
  });
});

module.exports = db;
