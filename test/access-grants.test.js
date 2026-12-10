const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validateGrantInput,
  resolveEffectiveAccess,
  levelAllows
} = require('../src/models/access');

test('explicit deny overrides allow across accounts', () => {
  const grants = [
    { id: 'allow-1', effect: 'ALLOW', access_level: 'ADMIN', revoked_at: null, expires_at: null },
    { id: 'deny-1', effect: 'DENY', access_level: 'READ', revoked_at: null, expires_at: null }
  ];
  assert.deepEqual(resolveEffectiveAccess(grants), {
    effect: 'DENY',
    accessLevel: 'READ',
    grantId: 'deny-1'
  });
});

test('highest allow level wins without deny', () => {
  const grants = [
    { id: 'read', effect: 'ALLOW', access_level: 'READ', revoked_at: null, expires_at: null },
    { id: 'write', effect: 'ALLOW', access_level: 'WRITE', revoked_at: null, expires_at: null }
  ];
  assert.equal(resolveEffectiveAccess(grants).accessLevel, 'WRITE');
});

test('expired and revoked grants are ignored', () => {
  const grants = [
    { id: 'expired', effect: 'ALLOW', access_level: 'ADMIN', revoked_at: null, expires_at: '2000-01-01T00:00:00Z' },
    { id: 'revoked', effect: 'ALLOW', access_level: 'WRITE', revoked_at: '2025-01-01T00:00:00Z', expires_at: null }
  ];
  assert.equal(resolveEffectiveAccess(grants).effect, 'DENY');
});

test('cross-account required levels are compared consistently', () => {
  assert.equal(levelAllows('WRITE', 'READ'), true);
  assert.equal(levelAllows('READ', 'WRITE'), false);
  assert.equal(levelAllows('ADMIN', 'WRITE'), true);
});

test('grant input rejects invalid targets and access levels', () => {
  assert.throws(
    () => validateGrantInput({ subjectUserId: 'u1', targetType: 'UNKNOWN', targetId: '1', targetName: 'One', accessLevel: 'READ' }),
    /Invalid targetType/
  );
  assert.throws(
    () => validateGrantInput({ subjectUserId: 'u1', targetType: 'GITHUB', targetId: '1', targetName: 'One', accessLevel: 'SUPER' }),
    /Invalid accessLevel/
  );
});
