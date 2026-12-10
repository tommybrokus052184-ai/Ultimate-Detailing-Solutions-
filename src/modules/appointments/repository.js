async function listMine(db, user) {
  if (user.role === 'CUSTOMER') {
    const { rows } = await db.query(
      `SELECT * FROM appointments WHERE customer_id = $1 ORDER BY start_at`,
      [user.customerId]
    );
    return rows;
  }
  const { rows } = await db.query(
    `SELECT * FROM appointments WHERE technician_id = $1 ORDER BY start_at`,
    [user.id]
  );
  return rows;
}

async function findConflict(client, technicianId, startAt, endAt) {
  const result = await client.query(
    `SELECT 1 FROM appointments
     WHERE technician_id = $1
       AND status IN ('scheduled', 'confirmed', 'in_progress')
       AND start_at < $3 AND end_at > $2
     LIMIT 1`,
    [technicianId, startAt, endAt]
  );
  return result.rowCount > 0;
}

async function insert(client, { customerId, technicianId, startAt, endAt, notes }) {
  const { rows } = await client.query(
    `INSERT INTO appointments
       (customer_id, technician_id, start_at, end_at, status, notes)
     VALUES ($1, $2, $3, $4, 'scheduled', $5)
     RETURNING *`,
    [customerId, technicianId, startAt, endAt, notes]
  );
  return rows[0];
}

module.exports = { listMine, findConflict, insert };
