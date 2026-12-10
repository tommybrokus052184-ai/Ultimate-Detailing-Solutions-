const db = require('../../db');

async function jobAccess(user, jobId, write = false) {
  const { rows } = await db.query('SELECT * FROM jobs WHERE id = $1', [jobId]);
  const job = rows[0];
  if (!job) return false;

  if (['OWNER', 'ADMIN', 'OFFICE'].includes(user.role)) return true;
  if (user.role === 'TECHNICIAN') return job.assigned_technician_id === user.id;
  if (user.role === 'CUSTOMER') return !write && job.customer_id === user.customerId;
  return false;
}

module.exports = { jobAccess };
