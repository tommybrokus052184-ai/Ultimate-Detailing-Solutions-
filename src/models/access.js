const ACCESS_LEVELS = ['READ', 'WRITE', 'ADMIN'];
const TARGET_TYPES = ['GITHUB', 'SHAREPOINT', 'ONEDRIVE', 'TOMMY_USER'];
const EFFECTS = ['ALLOW', 'DENY'];

const levelRank = { READ: 1, WRITE: 2, ADMIN: 3 };

function validateGrantInput(body = {}) {
  const subjectUserId = String(body.subjectUserId || '').trim();
  const targetType = String(body.targetType || '').trim().toUpperCase();
  const targetId = String(body.targetId || '').trim();
  const targetName = String(body.targetName || '').trim();
  const accessLevel = String(body.accessLevel || '').trim().toUpperCase();
  const effect = String(body.effect || 'ALLOW').trim().toUpperCase();
  const expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;

  if (!subjectUserId) throw Object.assign(new Error('subjectUserId is required.'), { status: 400 });
  if (!TARGET_TYPES.includes(targetType)) throw Object.assign(new Error('Invalid targetType.'), { status: 400 });
  if (!targetId) throw Object.assign(new Error('targetId is required.'), { status: 400 });
  if (!targetName) throw Object.assign(new Error('targetName is required.'), { status: 400 });
  if (!ACCESS_LEVELS.includes(accessLevel)) throw Object.assign(new Error('Invalid accessLevel.'), { status: 400 });
  if (!EFFECTS.includes(effect)) throw Object.assign(new Error('Invalid effect.'), { status: 400 });
  if (expiresAt && Number.isNaN(expiresAt.getTime())) throw Object.assign(new Error('expiresAt must be an ISO 8601 date.'), { status: 400 });
  if (expiresAt && expiresAt <= new Date()) throw Object.assign(new Error('expiresAt must be in the future.'), { status: 400 });

  return { subjectUserId, targetType, targetId, targetName, accessLevel, effect, expiresAt: expiresAt?.toISOString() || null };
}

function resolveEffectiveAccess(grants) {
  const now = Date.now();
  const active = grants.filter((grant) =>
    !grant.revoked_at &&
    (!grant.expires_at || new Date(grant.expires_at).getTime() > now)
  );

  if (active.some((grant) => grant.effect === 'DENY')) {
    const deny = active.filter((grant) => grant.effect === 'DENY')
      .sort((a, b) => levelRank[b.access_level] - levelRank[a.access_level])[0];
    return { effect: 'DENY', accessLevel: deny.access_level, grantId: deny.id };
  }

  const allowed = active.filter((grant) => grant.effect === 'ALLOW');
  if (!allowed.length) return { effect: 'DENY', accessLevel: null, grantId: null };
  const best = allowed.sort((a, b) => levelRank[b.access_level] - levelRank[a.access_level])[0];
  return { effect: 'ALLOW', accessLevel: best.access_level, grantId: best.id };
}

function levelAllows(actual, required) {
  return Boolean(actual && levelRank[actual] >= levelRank[required]);
}

module.exports = { ACCESS_LEVELS, TARGET_TYPES, EFFECTS, validateGrantInput, resolveEffectiveAccess, levelAllows };
