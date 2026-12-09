const db = require('./db');

async function writeAuditLog(req, { action, entityType = null, entityId = null, details = {} }) {
  await db.query(
    `INSERT INTO audit_logs
       (user_id, action, entity_type, entity_id, ip, user_agent, details)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      req.session?.user?.id || null,
      action,
      entityType,
      entityId == null ? null : String(entityId),
      req.ip || null,
      req.get('user-agent') || null,
      JSON.stringify(details)
    ]
  );
}

module.exports = { writeAuditLog };
