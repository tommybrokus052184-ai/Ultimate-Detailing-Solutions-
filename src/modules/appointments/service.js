const repository = require('./repository');

const STAFF_ROLES = new Set(['ADMIN', 'OWNER', 'OFFICE']);

function inputError(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

async function createAppointment({ db, user, input, audit }) {
  const { technicianId, startAt, endAt, notes } = input;
  const customerId = user.role === 'CUSTOMER' ? user.customerId : input.customerId;
  const start = Date.parse(startAt);
  const end = Date.parse(endAt);

  if (!customerId || !technicianId || !Number.isFinite(start) || !Number.isFinite(end) || start >= end) {
    throw inputError('Valid customer, technician, startAt, and endAt are required.');
  }
  if (user.role === 'CUSTOMER' && customerId !== user.customerId) {
    throw Object.assign(new Error('Customers may only book for their own account.'), { statusCode: 403 });
  }
  if (user.role !== 'CUSTOMER' && !STAFF_ROLES.has(user.role)) {
    throw Object.assign(new Error('Insufficient permissions.'), { statusCode: 403 });
  }

  const client = await db.connect();
  let committed = false;
  try {
    await client.query('BEGIN');
    // The transaction-scoped lock serializes availability checks for this technician.
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [technicianId]);
    const conflict = await repository.findConflict(client, technicianId, new Date(start).toISOString(), new Date(end).toISOString());
    if (conflict) {
      throw Object.assign(new Error('Technician has an overlapping active appointment.'), { statusCode: 409 });
    }

    const appointment = await repository.insert(client, {
      customerId,
      technicianId,
      startAt: new Date(start).toISOString(),
      endAt: new Date(end).toISOString(),
      notes: notes || null
    });
    await client.query('COMMIT');
    committed = true;

    if (audit) {
      try {
        await audit({
          action: 'appointment.created',
          entityType: 'appointment',
          entityId: appointment.id,
          details: { technicianId, startAt: new Date(start).toISOString(), endAt: new Date(end).toISOString() }
        });
      } catch (error) {
        console.error('Appointment audit logging failed:', error);
      }
    }
    return appointment;
  } catch (error) {
    if (!committed) await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { createAppointment };
