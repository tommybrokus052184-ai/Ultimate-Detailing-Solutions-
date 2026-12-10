const assert = require('node:assert/strict');
const test = require('node:test');
const { processCompletedCheckout } = require('../src/modules/payments/webhook-service');

function createFakeClient() {
  const state = { events: new Set(), audits: [], paymentUpdates: 0, invoiceStatus: 'sent' };
  return {
    state,
    async query(sql, params = []) {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [], rowCount: 0 };
      if (sql.includes('INSERT INTO stripe_webhook_events')) {
        if (state.events.has(params[0])) return { rows: [], rowCount: 0 };
        state.events.add(params[0]);
        return { rows: [{ event_id: params[0] }], rowCount: 1 };
      }
      if (sql.includes('UPDATE payments')) {
        state.paymentUpdates += 1;
        return { rows: [{ invoice_id: 'invoice-1' }], rowCount: 1 };
      }
      if (sql.includes('SELECT invoices.total_cents')) {
        return { rows: [{ total_cents: 5000, paid: 5000 }], rowCount: 1 };
      }
      if (sql.includes('UPDATE invoices')) {
        state.invoiceStatus = params[0];
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO audit_logs')) {
        state.audits.push(params);
        return { rows: [], rowCount: 1 };
      }
      throw new Error(`Unexpected SQL in fake DB: ${sql}`);
    }
  };
}

test('Stripe webhook processing is idempotent for a repeated event ID', async () => {
  const client = createFakeClient();
  const event = { id: 'evt_once' };
  const checkout = {
    id: 'cs_test',
    metadata: { invoiceId: 'invoice-1' },
    payment_intent: 'pi_test'
  };

  assert.deepEqual(await processCompletedCheckout({ client, event, checkout }), { duplicate: false });
  assert.deepEqual(await processCompletedCheckout({ client, event, checkout }), { duplicate: true });
  assert.equal(client.state.events.size, 1);
  assert.equal(client.state.paymentUpdates, 1);
  assert.equal(client.state.invoiceStatus, 'paid');
  assert.equal(client.state.audits.length, 1);
});
