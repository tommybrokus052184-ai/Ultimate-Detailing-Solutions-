const express = require('express');
const db = require('../db');
const stripe = require('../stripe');
const { requireAuth } = require('../middleware/auth');
const { writeAuditLog } = require('../audit');

const router = express.Router();

async function fetchInvoice(invoiceId) {
  const { rows } = await db.query(
    `SELECT invoice.*,
       COALESCE((
         SELECT sum(amount_cents)
         FROM payments
         WHERE invoice_id = invoice.id AND status = 'paid'
       ), 0)::int AS paid_cents
     FROM invoices invoice
     WHERE invoice.id = $1`,
    [invoiceId]
  );
  if (!rows[0]) return null;
  rows[0].balance_cents = Math.max(0, rows[0].total_cents - rows[0].paid_cents);
  return rows[0];
}

function canAccessInvoice(user, invoice) {
  return user.role === 'ADMIN' ||
    (user.role === 'CUSTOMER' && invoice.customer_id === user.customerId);
}

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const invoice = await fetchInvoice(req.params.id);
    if (!invoice) return res.status(404).json({ error: 'Invoice not found.' });
    if (!canAccessInvoice(req.session.user, invoice)) return res.status(403).end();
    return res.json(invoice);
  } catch (error) {
    next(error);
  }
});

router.post('/:id/checkout', requireAuth, async (req, res, next) => {
  try {
    const invoice = await fetchInvoice(req.params.id);
    if (!invoice) return res.status(404).json({ error: 'Invoice not found.' });
    if (!canAccessInvoice(req.session.user, invoice)) return res.status(403).end();
    if (invoice.balance_cents <= 0 || ['void', 'draft'].includes(invoice.status)) {
      return res.status(409).json({ error: 'This invoice is not payable.' });
    }

    const checkoutSession = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [{
        price_data: {
          currency: 'usd',
          unit_amount: invoice.balance_cents,
          product_data: { name: `Invoice ${invoice.invoice_number}` }
        },
        quantity: 1
      }],
      success_url: `${process.env.APP_URL}/payment-success`,
      cancel_url: `${process.env.APP_URL}/invoice/${invoice.id}`,
      metadata: { invoiceId: invoice.id }
    });

    await db.query(
      `INSERT INTO payments
         (invoice_id, amount_cents, status, stripe_checkout_session_id)
       VALUES ($1, $2, 'pending', $3)`,
      [invoice.id, invoice.balance_cents, checkoutSession.id]
    );
    await writeAuditLog(req, {
      action: 'invoice.checkout_created',
      entityType: 'invoice',
      entityId: invoice.id,
      details: { checkoutSessionId: checkoutSession.id, amountCents: invoice.balance_cents }
    });
    return res.status(201).json({ checkoutUrl: checkoutSession.url });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
