const db = require('../../db');
const { requireAuth } = require('../../middleware/auth');
const { writeAuditLog } = require('../../audit');
const { processCompletedCheckout } = require('./webhook-service');
const express = require('express');

const router = express.Router();

router.post('/', express.raw({ type: 'application/json' }), async (req, res) => {
  let event;
  try {
    event = require('../../stripe').webhooks.constructEvent(
      req.body,
      req.headers['stripe-signature'],
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch {
    return res.status(400).send('Invalid signature');
  }

  if (event.type !== 'checkout.session.completed') {
    return res.json({ received: true });
  }
  const checkout = event.data.object;
  if (!checkout.metadata?.invoiceId || checkout.payment_status !== 'paid' || !checkout.payment_intent) {
    return res.status(400).json({ error: 'Checkout session is missing required paid invoice data.' });
  }

  const client = await db.connect();
  try {
    const result = await processCompletedCheckout({ client, event, checkout });
    return res.json({ received: true, ...(result.duplicate ? { duplicate: true } : {}) });
  } catch (error) {
    console.error('Stripe webhook processing failed:', error);
    return res.status(500).json({ error: 'Webhook processing failed.' });
  } finally {
    client.release();
  }
});

module.exports = router;
