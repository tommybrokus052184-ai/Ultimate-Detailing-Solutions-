const assert = require('node:assert/strict');
const test = require('node:test');
const { createAppointment } = require('../src/modules/appointments/service');

function createFakeDb() {
  const appointments = [];
  let tail = Promise.resolve();
  const acquire = async () => {
    const previous = tail;
    let release;
    tail = new Promise((resolve) => { release = resolve; });
    await previous;
    return release;
  };

  return {
    appointments,
    async connect() {
      let unlock;
      return {
        async query(sql, params = []) {
          if (sql === 'BEGIN') return { rows: [], rowCount: 0 };
          if (sql.includes('pg_advisory_xact_lock')) {
            unlock = await acquire();
            return { rows: [], rowCount: 0 };
          }
          if (sql.includes('SELECT 1 FROM appointments')) {
            const [, technicianId, startAt, endAt] = [null, params[0], params[1], params[2]];
            const conflict = appointments.some((appointment) => appointment.technicianId === technicianId &&
              Date.parse(appointment.startAt) < Date.parse(endAt) && Date.parse(appointment.endAt) > Date.parse(startAt));
            return { rows: conflict ? [{}] : [], rowCount: conflict ? 1 : 0 };
          }
          if (sql.includes('INSERT INTO appointments')) {
            const [customerId, technicianId, startAt, endAt, notes] = params;
            const appointment = { id: `appointment-${appointments.length + 1}`, customerId, technicianId, startAt, endAt, notes };
            appointments.push(appointment);
            return { rows: [appointment], rowCount: 1 };
          }
          if (sql === 'COMMIT' || sql === 'ROLLBACK') {
            unlock?.();
            unlock = undefined;
            return { rows: [], rowCount: 0 };
          }
          throw new Error(`Unexpected SQL in fake DB: ${sql}`);
        },
        release() { unlock?.(); }
      };
    }
  };
}

test('serializes concurrent bookings and rejects overlapping appointments for a technician', async () => {
  const db = createFakeDb();
  const window = { startAt: '2026-12-11T10:00:00.000Z', endAt: '2026-12-11T11:00:00.000Z', technicianId: 'tech-1' };
  const bookings = ['customer-1', 'customer-2'].map((customerId) => createAppointment({
    db,
    user: { role: 'ADMIN' },
    input: { ...window, customerId }
  }));

  const results = await Promise.allSettled(bookings);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  const rejected = results.find((result) => result.status === 'rejected');
  assert.equal(rejected.reason.statusCode, 409);
  assert.equal(db.appointments.length, 1);
});
