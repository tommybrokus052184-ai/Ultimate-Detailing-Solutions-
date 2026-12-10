const express = require('express');
const db = require('../db');
const { writeAuditLog } = require('../audit');
const { validateGrantInput, resolveEffectiveAccess } = require('../models/access');

const router = express.Router();

function requireOwnerOrAdmin(req, res, next) {
  const user = req.session?.user;
  if (!user) return res.status(401).json({ error: 'Authentication required.' });
  if (!['OWNER', 'ADMIN'].includes(user.role)) {
    return res.status(403).json({ error: 'OWNER or ADMIN role required.' });
  }
  return next();
}

router.use(requireOwnerOrAdmin);

router.get('/access/grants', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT g.*, u.email AS subject_email, u.name AS subject_name
       FROM access_grants g
       JOIN users u ON u.id = g.subject_user_id
       WHERE g.revoked_at IS NULL
         AND (g.expires_at IS NULL OR g.expires_at > now())
       ORDER BY g.created_at DESC`,
      []
    );
    return res.json({ grants: rows });
  } catch (error) {
    return next(error);
  }
});

router.post('/access/grants', async (req, res, next) => {
  try {
    const input = validateGrantInput(req.body);
    const subject = await db.query(
      'SELECT id FROM users WHERE id = $1',
      [input.subjectUserId]
    );
    if (!subject.rowCount) return res.status(404).json({ error: 'Tommy user not found.' });

    const { rows } = await db.query(
      `INSERT INTO access_grants
         (subject_user_id, target_type, target_id, target_name,
          access_level, effect, expires_at, granted_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [input.subjectUserId, input.targetType, input.targetId, input.targetName,
       input.accessLevel, input.effect, input.expiresAt, req.session.user.id]
    );
    await writeAuditLog(req, {
      action: 'ACCESS_GRANT_CREATED',
      entityType: 'access_grant',
      entityId: rows[0].id,
      details: { ...input, grantedBy: req.session.user.id }
    });
    return res.status(201).json(rows[0]);
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    return next(error);
  }
});

router.delete('/access/grants/:id', async (req, res, next) => {
  try {
    const reason = String(req.body?.reason || '').trim().slice(0, 500);
    const { rows } = await db.query(
      `UPDATE access_grants
       SET revoked_at = now(), revoked_by = $2, revocation_reason = $3
       WHERE id = $1 AND revoked_at IS NULL
       RETURNING *`,
      [req.params.id, req.session.user.id, reason || null]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Active access grant not found.' });
    await writeAuditLog(req, {
      action: 'ACCESS_GRANT_REVOKED',
      entityType: 'access_grant',
      entityId: req.params.id,
      details: { revokedBy: req.session.user.id, reason: reason || null }
    });
    return res.json(rows[0]);
  } catch (error) {
    return next(error);
  }
});

router.post('/access/check', async (req, res, next) => {
  try {
    const subjectUserId = String(req.body?.subjectUserId || '').trim();
    const targetType = String(req.body?.targetType || '').trim().toUpperCase();
    const targetId = String(req.body?.targetId || '').trim();
    if (!subjectUserId || !targetType || !targetId) {
      return res.status(400).json({ error: 'subjectUserId, targetType, and targetId are required.' });
    }
    const { rows } = await db.query(
      `SELECT id, access_level, effect, expires_at, revoked_at
       FROM access_grants
       WHERE subject_user_id = $1 AND target_type = $2 AND target_id = $3`,
      [subjectUserId, targetType, targetId]
    );
    return res.json(resolveEffectiveAccess(rows));
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
