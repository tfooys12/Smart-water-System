// server.js
// This is the brain of the software side: it receives usage readings,
// tracks quota, and generates bills automatically.

const express = require('express');
const cors = require('cors');
const db = require('./db');

const app = express();
app.use(cors());
app.use(express.json());

const RATE_PER_LITRE = 5; // rupees per excess litre

function currentMonth() {
  return new Date().toISOString().slice(0, 7); // e.g. "2026-07"
}

// -------------------------------------------------------
// 1. ESP32 (or our simulator) sends a usage reading here.
// This is the endpoint Node-RED will call after receiving
// an MQTT message from HiveMQ.
// -------------------------------------------------------
app.post('/api/usage', (req, res) => {
  const { device_id, user_id, litres } = req.body;
  if (!user_id || litres === undefined) {
    return res.status(400).json({ error: 'user_id and litres are required' });
  }

  const month = currentMonth();
  const timestamp = new Date().toISOString();

  db.run(
    `INSERT INTO water_usage (device_id, user_id, litres_used, timestamp) VALUES (?, ?, ?, ?)`,
    [device_id || 'unknown', user_id, litres, timestamp],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });

      // Recalculate this month's total usage for the user
      db.get(
        `SELECT SUM(litres_used) AS total FROM water_usage
         WHERE user_id = ? AND timestamp LIKE ?`,
        [user_id, `${month}%`],
        (err, row) => {
          if (err) return res.status(500).json({ error: err.message });
          const totalUsed = row.total || 0;

          // Look up this user's quota for the current month
          db.get(
            `SELECT monthly_quota_litres FROM water_allocation
             WHERE user_id = ? AND effective_month = ?`,
            [user_id, month],
            (err, allocRow) => {
              if (err) return res.status(500).json({ error: err.message });
              const quota = allocRow ? allocRow.monthly_quota_litres : 0;
              const excess = Math.max(0, totalUsed - quota);
              const amountDue = excess * RATE_PER_LITRE;

              let billed = false;
              if (excess > 0) {
                billed = true;
                // Upsert: update existing pending bill for this month, or insert a new one
                db.get(
                  `SELECT bill_id FROM bills WHERE user_id = ? AND month = ? AND status = 'Pending'`,
                  [user_id, month],
                  (err, billRow) => {
                    if (billRow) {
                      db.run(
                        `UPDATE bills SET total_used_litres = ?, excess_litres = ?, amount_due = ? WHERE bill_id = ?`,
                        [totalUsed, excess, amountDue, billRow.bill_id]
                      );
                    } else {
                      db.run(
                        `INSERT INTO bills (user_id, month, quota_litres, total_used_litres, excess_litres, amount_due, status, generated_at)
                         VALUES (?, ?, ?, ?, ?, ?, 'Pending', ?)`,
                        [user_id, month, quota, totalUsed, excess, amountDue, new Date().toISOString()]
                      );
                    }
                  }
                );
              }

              // NOTE: supply is never interrupted here, by design.
              // The valve is only ever closed by the separate end-of-day check.
              res.json({ totalUsed, quota, excess, amountDue, billed });
            }
          );
        }
      );
    }
  );
});

// -------------------------------------------------------
// 2. Dashboard polls this to show live usage vs quota
// -------------------------------------------------------
app.get('/api/usage/:userId', (req, res) => {
  const { userId } = req.params;
  const month = currentMonth();

  db.get(
    `SELECT SUM(litres_used) AS total FROM water_usage WHERE user_id = ? AND timestamp LIKE ?`,
    [userId, `${month}%`],
    (err, row) => {
      if (err) return res.status(500).json({ error: err.message });
      const totalUsed = row.total || 0;

      db.get(
        `SELECT monthly_quota_litres FROM water_allocation WHERE user_id = ? AND effective_month = ?`,
        [userId, month],
        (err, allocRow) => {
          const quota = allocRow ? allocRow.monthly_quota_litres : 0;
          res.json({ totalUsed, quota, remaining: Math.max(0, quota - totalUsed) });
        }
      );
    }
  );
});

// -------------------------------------------------------
// 3. Admin sets/updates a user's monthly quota
// -------------------------------------------------------
app.post('/api/allocation', (req, res) => {
  const { user_id, quota } = req.body;
  const month = currentMonth();
  db.run(
    `INSERT INTO water_allocation (user_id, monthly_quota_litres, effective_month) VALUES (?, ?, ?)`,
    [user_id, quota, month],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true, allocation_id: this.lastID });
    }
  );
});

// -------------------------------------------------------
// 4. Bill history for a user
// -------------------------------------------------------
app.get('/api/bills/:userId', (req, res) => {
  db.all(`SELECT * FROM bills WHERE user_id = ? ORDER BY generated_at DESC`, [req.params.userId], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// -------------------------------------------------------
// 5. Mark a bill as paid
// -------------------------------------------------------
app.post('/api/bills/:billId/pay', (req, res) => {
  db.run(`UPDATE bills SET status = 'Paid' WHERE bill_id = ?`, [req.params.billId], function (err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

// -------------------------------------------------------
// 6. This is what Node-RED's end-of-day cron calls.
// Returns whether this user has any unpaid bill right now.
// If true, Node-RED will publish the valve-close command.
// -------------------------------------------------------
app.get('/api/bills/check/:userId', (req, res) => {
  db.get(
    `SELECT COUNT(*) AS count FROM bills WHERE user_id = ? AND status = 'Pending'`,
    [req.params.userId],
    (err, row) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ unpaid: row.count > 0 });
    }
  );
});

const PORT = 3000;
app.listen(PORT, () => console.log(`Backend running at http://localhost:${PORT}`));
