const express = require('express');
const db = require('../db');
const { requirePermission } = require('../middleware/permissions');

const router = express.Router();

router.get('/jobs/:jobId/workflow', requirePermission('WORKFLOW_READ'), async (req, res, next) => {
  try {
    const job = await db.query('SELECT id FROM work_orders WHERE id = $1', [req.params.jobId]);
    if (!job.rowCount) return res.status(404).json({ error: 'Job not found.' });

    const { rows } = await db.query(
      `SELECT * FROM job_checklist_items
       WHERE job_id = $1
       ORDER BY sort_order, created_at`,
      [req.params.jobId]
    );
    return res.json(rows);
  } catch (error) {
    return next(error);
  }
});

async function addWorkflowItem(req, res, next) {
  try {
    const item = String(req.body?.item || '').trim().slice(0, 500);
    if (!item) return res.status(400).json({ error: 'Workflow item is required.' });

    const parsedOrder = Number(req.body?.sortOrder ?? 0);
    if (!Number.isInteger(parsedOrder)) {
      return res.status(400).json({ error: 'sortOrder must be an integer.' });
    }

    const { rows } = await db.query(
      `INSERT INTO job_checklist_items (job_id, item, sort_order)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [req.params.jobId, item, parsedOrder]
    );
    return res.status(201).json(rows[0]);
  } catch (error) {
    return next(error);
  }
}

router.post('/jobs/:jobId/workflow', requirePermission('WORKFLOW_WRITE'), addWorkflowItem);
router.post('/jobs/:jobId/checklist', requirePermission('WORKFLOW_WRITE'), addWorkflowItem);

router.put('/workflow/:itemId', requirePermission('WORKFLOW_WRITE'), async (req, res, next) => {
  try {
    if (typeof req.body?.completed !== 'boolean') {
      return res.status(400).json({ error: 'completed must be a boolean.' });
    }
    const notes = String(req.body.notes || '').slice(0, 1000);
    const { rows } = await db.query(
      `UPDATE job_checklist_items
       SET completed = $1,
           completed_by = CASE WHEN $1 THEN $2 ELSE NULL END,
           completed_at = CASE WHEN $1 THEN now() ELSE NULL END,
           notes = $3
       WHERE id = $4
       RETURNING *`,
      [req.body.completed, req.session.user.id, notes, req.params.itemId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Workflow item not found.' });
    return res.json(rows[0]);
  } catch (error) {
    return next(error);
  }
});

router.post('/jobs/:jobId/approve', requirePermission('WORKFLOW_APPROVE'), async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `UPDATE work_orders
       SET workflow_approved_by = $1, workflow_approved_at = now()
       WHERE id = $2
       RETURNING id, workflow_approved_by, workflow_approved_at`,
      [req.session.user.id, req.params.jobId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Job not found.' });
    return res.json({ approved: true, ...rows[0] });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
