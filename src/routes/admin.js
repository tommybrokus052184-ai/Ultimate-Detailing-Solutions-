const express = require('express');
const db = require('../db');

const router = express.Router();
const allowedPermissions = new Set([
  'WORKFLOW_READ',
  'WORKFLOW_WRITE',
  'WORKFLOW_APPROVE',
  'JOBS_WRITE',
  'SCHEDULE_WRITE',
  'INVOICES_WRITE',
  'PHOTOS_WRITE',
  'ADMIN_USERS'
]);

router.post('/users/:userId/permissions', async (req, res, next) => {
  try {
    const currentUser = req.session?.user;
    if (!currentUser) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (currentUser.role !== 'OWNER') {
      return res.status(403).json({ error: 'Only the owner can grant permissions.' });
    }

    const permission = String(req.body?.permission || '').trim();
    if (!allowedPermissions.has(permission)) {
      return res.status(400).json({ error: 'Invalid permission.' });
    }

    const { rows } = await db.query(
      `INSERT INTO user_permissions (user_id, permission, granted_by)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id, permission)
       DO UPDATE SET granted_by = EXCLUDED.granted_by,
                     granted_at = now(),
                     revoked_at = NULL
       RETURNING *`,
      [req.params.userId, permission, currentUser.id]
    );
    return res.status(200).json(rows[0]);
  } catch (error) {
    return next(error);
  }
});

router.delete('/users/:userId/permissions/:permission', async (req, res, next) => {
  try {
    if (!req.session?.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (req.session.user.role !== 'OWNER') {
      return res.status(403).json({ error: 'Only the owner can revoke permissions.' });
    }

    const { rows } = await db.query(
      `UPDATE user_permissions
       SET revoked_at = now()
       WHERE user_id = $1 AND permission = $2 AND revoked_at IS NULL
       RETURNING *`,
      [req.params.userId, req.params.permission]
    );
    if (!rows[0]) {
      return res.status(404).json({ error: 'Active permission not found.' });
    }
    return res.json(rows[0]);
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
