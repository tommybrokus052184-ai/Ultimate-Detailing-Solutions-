const express = require('express');
const db = require('../db');
const stripe = require('../stripe');
const { writeAuditLog } = require('../audit');

const router = express.Router();

router.post('/', express.raw({ type: 'application/json' }), async (req, res) => {
  let event;
  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      req.headers['stripe-signature'],
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (error) {
    return res.status(400).send('Invalid signature');
  }

  if (event.type !== 'checkout.session.completed') {
    return res.json({ received: true });
  }

  const checkout = event.data.object;
  const invoiceId = checkout.metadata?.invoiceId;
  if (!invoiceId || checkout.payment_status !== 'paid' || !checkout.payment_intent) {
    return res.status(400).json({ error: 'Checkout session is missing required paid invoice data.' });
  }

  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const claimed = await client.query(
      `INSERT INTO stripe_webhook_events (event_id)
       VALUES ($1) ON CONFLICT DO NOTHING RETURNING event_id`,
      [event.id]
    );
    if (!claimed.rowCount) {
      await client.query('COMMIT');
      return res.json({ received: true, duplicate: true });
    }

    const paymentUpdate = await client.query(
      `UPDATE payments
       SET status = 'paid', stripe_payment_intent_id = $1, paid_at = now()
       WHERE stripe_checkout_session_id = $2 AND invoice_id = $3
       RETURNING invoice_id`,
      [checkout.payment_intent, checkout.id, invoiceId]
    );
    if (!paymentUpdate.rowCount) {
      throw new Error(`No payment record matches Stripe Checkout session ${checkout.id}`);
    }

    const { rows } = await client.query(
      `SELECT invoices.total_cents,
         COALESCE(sum(payments.amount_cents) FILTER (WHERE payments.status = 'paid'), 0)::int AS paid
       FROM invoices
       LEFT JOIN payments ON payments.invoice_id = invoices.id
       WHERE invoices.id = $1
       GROUP BY invoices.id`,
      [invoiceId]
    );
    if (!rows[0]) throw new Error(`Invoice ${invoiceId} was not found`);
    const invoiceStatus = rows[0].paid >= rows[0].total_cents ? 'paid' : 'partially_paid';
    await client.query('UPDATE invoices SET status = $1 WHERE id = $2', [invoiceStatus, invoiceId]);
    await client.query('COMMIT');

    await db.query(
      `INSERT INTO audit_logs (action, entity_type, entity_id, details)
       VALUES ('payment.paid', 'invoice', $1, $2)`,
      [invoiceId, JSON.stringify({ stripeEventId: event.id, checkoutSessionId: checkout.id })]
    );
    return res.json({ received: true });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Stripe webhook processing failed:', error);
    return res.status(500).json({ error: 'Webhook processing failed.' });
  } finally {
    client.release();
  }
});

module.exports = router;
