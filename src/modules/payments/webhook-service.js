async function processCompletedCheckout({ client, event, checkout }) {
  const invoiceId = checkout.metadata.invoiceId;
  await client.query('BEGIN');
  try {
    const claimed = await client.query(
      `INSERT INTO stripe_webhook_events (event_id)
       VALUES ($1) ON CONFLICT DO NOTHING RETURNING event_id`,
      [event.id]
    );
    if (!claimed.rowCount) {
      await client.query('COMMIT');
      return { duplicate: true };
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
    await client.query(
      `INSERT INTO audit_logs (action, entity_type, entity_id, details)
       VALUES ('payment.paid', 'invoice', $1, $2)`,
      [invoiceId, JSON.stringify({ stripeEventId: event.id, checkoutSessionId: checkout.id })]
    );
    await client.query('COMMIT');
    return { duplicate: false };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  }
}

module.exports = { processCompletedCheckout };
