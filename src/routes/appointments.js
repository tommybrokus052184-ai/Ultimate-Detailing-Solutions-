const express = require('express');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');
const { writeAuditLog } = require('../audit');

const router = express.Router();
const ACTIVE_STATUSES = ['scheduled', 'confirmed', 'in_progress'];

router.get('/mine', requireAuth, async (req, res, next) => {
  try {
    const user = req.session.user;
    if (user.role === 'CUSTOMER') {
      const { rows } = await db.query(
        `SELECT * FROM appointments
         WHERE customer_id = $1
         ORDER BY start_at`,
        [user.customerId]
      );
      return res.json(rows);
    }

    if (user.role === 'TECHNICIAN') {
      const { rows } = await db.query(
        `SELECT * FROM appointments
         WHERE technician_id = $1
         ORDER BY start_at`,
        [user.id]
      );
      return res.json(rows);
    }

    return res.status(403).json({
      error: 'Use the administrative schedule endpoint.'
    });
  } catch (error) {
    next(error);
  }
});

router.post('/', requireAuth, async (req, res, next) => {
  const user = req.session.user;
  const { technicianId, startAt, endAt, notes } = req.body || {};
  const customerId = user.role === 'CUSTOMER' ? user.customerId : req.body?.customerId;

  if (!['CUSTOMER', 'ADMIN'].includes(user.role)) {
    return res.status(403).json({ error: 'Only customers or administrators can book appointments.' });
  }
  if (!customerId || !technicianId || !startAt || !endAt ||
      Number.isNaN(Date.parse(startAt)) || Number.isNaN(Date.parse(endAt)) ||
      Date.parse(startAt) >= Date.parse(endAt)) {
    return res.status(400).json({ error: 'Valid customer, technician, startAt, and endAt are required.' });
  }

  const client = await db.connect();
  try {
    await client.query('BEGIN');
    // Serialize availability checks per technician so concurrent requests cannot double-book.
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [technicianId]);
    const conflict = await client.query(
      `SELECT 1
       FROM appointments
       WHERE technician_id = $1
         AND status IN ('scheduled', 'confirmed', 'in_progress')
         AND start_at < $3
         AND end_at > $2
       LIMIT 1`,
      [technicianId, startAt, endAt]
    );

    if (conflict.rowCount) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Technician has an overlapping active appointment.' });
    }

    const result = await client.query(
      `INSERT INTO appointments
         (customer_id, technician_id, start_at, end_at, status, notes)
       VALUES ($1, $2, $3, $4, 'scheduled', $5)
       RETURNING *`,
      [customerId, technicianId, startAt, endAt, notes || null]
    );
    await client.query('COMMIT');
    await writeAuditLog(req, {
      action: 'appointment.created',
      entityType: 'appointment',
      entityId: result.rows[0].id,
      details: { technicianId, startAt, endAt }
    });
    return res.status(201).json(result.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    next(error);
  } finally {
    client.release();
  }
});

module.exports = router;
