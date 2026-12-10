const path = require('node:path');
require('dotenv').config({ path: path.resolve(process.cwd(), '.env') });

const express = require('express');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const db = require('./db');
const appointmentsRouter = require('./routes/appointments');
const invoicesRouter = require('./routes/invoices');
const stripeWebhooksRouter = require('./routes/webhooks');
const adminRouter = require('./routes/admin');
const workflowRouter = require('./routes/workflow');
const accessGrantsRouter = require('./routes/access-grants');

const app = express();
const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret || Buffer.byteLength(sessionSecret) < 32) {
  throw new Error('SESSION_SECRET must contain at least 32 bytes.');
}

app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : false);
app.use(express.static(path.resolve(__dirname, '..', 'public')));
app.use(session({
  store: new PgSession({ pool: db, tableName: 'user_sessions', createTableIfMissing: true }),
  name: 'uds.sid',
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 1000 * 60 * 60 * 12
  }
}));

// Stripe needs the exact raw request body for signature verification; mount before express.json().
app.use('/api/webhooks/stripe', stripeWebhooksRouter);
app.use(express.json({ limit: '1mb' }));
app.get('/health', async (req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ status: 'ok' });
  } catch (error) {
    res.status(503).json({ status: 'unavailable' });
  }
});
app.use('/api/appointments', appointmentsRouter);
app.use('/api/invoices', invoicesRouter);
app.use('/api/admin', adminRouter);
app.use('/api/admin', accessGrantsRouter);
app.use('/api', workflowRouter);
app.use((req, res) => res.status(404).json({ error: 'Not found.' }));
app.use((error, req, res, next) => {
  console.error(error);
  if (res.headersSent) return next(error);
  res.status(500).json({ error: 'Internal server error.' });
});

module.exports = app;
