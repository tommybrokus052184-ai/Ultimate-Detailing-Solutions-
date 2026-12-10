const express = require('express');
const db = require('../../db');
const { requireAuth } = require('../../middleware/auth');
const { writeAuditLog } = require('../../audit');
const service = require('./service');
const repository = require('./repository');

const router = express.Router();
const BOOKING_ROLES = ['CUSTOMER', 'ADMIN', 'OWNER', 'OFFICE'];

router.get('/mine', requireAuth, async (req, res, next) => {
  try {
    const user = req.session.user;
    if (!['CUSTOMER', 'TECHNICIAN'].includes(user.role)) {
      return res.status(403).json({ error: 'Use the administrative schedule endpoint.' });
    }
    return res.json(await repository.listMine(db, user));
  } catch (error) {
    return next(error);
  }
});

router.post('/', requireAuth, async (req, res, next) => {
  const user = req.session.user;
  if (!BOOKING_ROLES.includes(user.role)) {
    return res.status(403).json({ error: 'Only customers or staff can book appointments.' });
  }

  try {
    const appointment = await service.createAppointment({
      db,
      user,
      input: req.body || {},
      audit: (entry) => writeAuditLog(req, entry)
    });
    return res.status(201).json(appointment);
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    return next(error);
  }
});

module.exports = router;
