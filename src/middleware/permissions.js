const db = require('../db');

async function hasPermission(userId, permission) {
  const result = await db.query(
    `SELECT 1
     FROM user_permissions
     WHERE user_id = $1
       AND permission = $2
       AND revoked_at IS NULL
     LIMIT 1`,
    [userId, permission]
  );
  return result.rowCount > 0;
}

function requirePermission(permission) {
  return async (req, res, next) => {
    try {
      const user = req.session?.user;
      if (!user) {
        return res.status(401).json({ error: 'Authentication required.' });
      }

      // Owners retain complete control.
      if (user.role === 'OWNER') return next();

      if (!await hasPermission(user.id, permission)) {
        return res.status(403).json({
          error: `This account does not have ${permission} permission.`
        });
      }
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

module.exports = { hasPermission, requirePermission };
