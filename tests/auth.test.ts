import test from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET = 'sekret-tylko-do-testow-0123456789abcdef';
const auth = import('../src/server/auth');
const user = { userId: 'u1', email: 'a@b.pl', username: 'Gracz', sid: 's1' };
const inHour = () => new Date(Date.now() + 3_600_000);

test('token: poprawny przechodzi, zmieniony i wygasły nie', async () => {
  const { generateToken, verifyToken } = await auth;
  const token = generateToken(user, inHour());
  assert.equal(verifyToken(token)?.userId, 'u1');

  const [, signature] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ ...user, userId: 'admin', exp: 9999999999 })).toString('base64url');
  assert.equal(verifyToken(`${forged}.${signature}`), null);
  assert.equal(verifyToken(generateToken(user, new Date(Date.now() - 1000))), null);
  assert.equal(verifyToken('smieci'), null);
  assert.equal(verifyToken(null), null);
});

test('hasło: pasuje tylko właściwe, a sól jest za każdym razem inna', async () => {
  const { hashPassword, verifyPassword } = await auth;
  const a = hashPassword('tajne-haslo');
  assert.ok(verifyPassword('tajne-haslo', a.hash, a.salt));
  assert.ok(!verifyPassword('inne-haslo', a.hash, a.salt));
  assert.notEqual(hashPassword('tajne-haslo').hash, a.hash);
});
