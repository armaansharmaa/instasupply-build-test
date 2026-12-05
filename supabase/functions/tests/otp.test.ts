import { assertEquals } from '@std/assert';
import { type Dependencies, handler } from '../_shared/otp.ts';
import type { AuthUser } from '../_shared/auth.ts';

const userId = '10000000-0000-0000-0000-000000000001';
const sessionId = '20000000-0000-0000-0000-000000000001';
const otherSession = '20000000-0000-0000-0000-000000000002';
const challengeId = '30000000-0000-4000-8000-000000000001';
function jwt(session = sessionId, method = 'password') {
  return `header.${
    btoa(JSON.stringify({ sub: userId, session_id: session, amr: [{ method }] }))
  }.signature`;
}
function setup(
  user: AuthUser = { id: userId, phone: '15555550101', phone_confirmed_at: '2026-01-01' },
) {
  let attempts = 0;
  let consumed = false;
  let expired = false;
  let revoked = false;
  const deps: Dependencies = {
    now: () => Date.parse('2026-11-30T00:00:00Z'),
    getUser: () => Promise.resolve(user),
    rpc: (name, args) => {
      if (name === 'srv_create_otp_challenge') {
        return Promise.resolve({ id: challengeId, expires_at: '2026-12-01T00:00:00Z' });
      }
      if (name === 'srv_begin_otp_attempt') {
        if (args.p_session !== sessionId || args.p_challenge !== challengeId) {
          throw new Error('challenge_not_found');
        }
        if (consumed) throw new Error('challenge_consumed');
        if (expired) throw new Error('challenge_expired');
        if (attempts === 5) throw new Error('too_many_attempts');
        return Promise.resolve([{
          attempts_left: 4 - attempts++,
          phone: '+15555550101',
          purpose: 'login',
        }]);
      }
      if (consumed) throw new Error('challenge_not_found');
      consumed = true;
      return Promise.resolve('driver');
    },
    auth: (path, _method, data) => {
      if (path === '/verify') {
        return Promise.resolve(
          (data as { token: string }).token === '123456'
            ? { status: 200, data: { access_token: jwt(otherSession, 'otp') } }
            : { status: 400, data: {} },
        );
      }
      if (path.startsWith('/logout')) revoked = true;
      return Promise.resolve({ status: 200, data: {} });
    },
  };
  async function call(kind: 'challenge' | 'verify', data: unknown, token = jwt()) {
    const response = await handler(kind, deps)(
      new Request('http://localhost', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}` },
        body: JSON.stringify(data),
      }),
    );
    return { status: response.status, data: await response.json() };
  }
  return {
    call,
    deps,
    get consumed() {
      return consumed;
    },
    get revoked() {
      return revoked;
    },
    expire() {
      expired = true;
    },
  };
}

Deno.test('password factor and strict challenge body', async () => {
  const fake = setup();
  assertEquals(
    (await fake.call('challenge', { purpose: 'login' }, jwt(sessionId, 'otp'))).data.error.code,
    'not_password_session',
  );
  assertEquals(
    (await fake.call('challenge', { purpose: 'enroll', phone: '+15555550101' })).data.error.code,
    'phone_already_enrolled',
  );
  assertEquals(
    (await fake.call('challenge', { purpose: 'login', phone: '+15555550101' })).data.error.code,
    'invalid_body',
  );
  assertEquals((await fake.call('challenge', { purpose: 'login' }, 'publishable-key')).status, 401);
  const unenrolled = setup({ id: userId });
  assertEquals(
    (await unenrolled.call('challenge', { purpose: 'login' })).data.error.code,
    'no_phone_enrolled',
  );
  assertEquals(
    (await unenrolled.call('challenge', { purpose: 'enroll', phone: '15555550101' })).data.error
      .code,
    'invalid_phone',
  );
  assertEquals(
    (await unenrolled.call('challenge', { purpose: 'enroll', phone: '+15555550101' })).data
      .phone_masked,
    '•••0101',
  );
});
Deno.test('failed codes count, sixth attempt rejected', async () => {
  const fake = setup();
  for (let i = 0; i < 5; i++) {
    const result = await fake.call('verify', { challenge_id: challengeId, code: '000000' });
    assertEquals(result.status, 400);
    assertEquals(result.data.error, {
      code: 'invalid_code',
      message: 'invalid_code',
      attempts_left: 4 - i,
    });
    assertEquals(fake.consumed, false);
  }
  const result = await fake.call('verify', { challenge_id: challengeId, code: '123456' });
  assertEquals(result.status, 429);
  assertEquals(result.data.error.code, 'too_many_attempts');
});
Deno.test('session binding, expiry, consumption and OTP session cleanup', async () => {
  const fake = setup();
  const input = { challenge_id: challengeId, code: '123456' };
  assertEquals((await fake.call('verify', input, jwt(otherSession))).status, 404);
  fake.expire();
  assertEquals((await fake.call('verify', input)).status, 410);
  const success = setup();
  assertEquals((await success.call('verify', input)).data, { verified: true, role: 'driver' });
  assertEquals(success.consumed, true);
  assertEquals(success.revoked, true);
  assertEquals((await success.call('verify', input)).status, 404);
  assertEquals((await setup().call('verify', { ...input, extra: true })).status, 400);
});

Deno.test('oversized and invalid request bodies never reach Auth or RPC', async () => {
  const fake = setup();
  assertEquals(
    (await fake.call('challenge', { purpose: 'login', extra: 'x'.repeat(2048) })).status,
    400,
  );
  assertEquals(
    (await fake.call('verify', { challenge_id: challengeId, code: 'abcd' })).status,
    400,
  );
});

Deno.test('OTP session is revoked even when challenge completion loses a race', async () => {
  const fake = setup();
  const original = fake.deps.rpc;
  fake.deps.rpc = (name, args) => {
    if (name === 'srv_complete_otp_challenge') throw new Error('challenge_not_found');
    return original(name, args);
  };
  const result = await fake.call('verify', { challenge_id: challengeId, code: '123456' });
  assertEquals(result.status, 404);
  assertEquals(fake.revoked, true);
  assertEquals(fake.consumed, false);
});

Deno.test('OTP session for a different user cannot verify the password session', async () => {
  const fake = setup();
  const original = fake.deps.auth;
  const wrongUserToken = `header.${
    btoa(JSON.stringify({ sub: 'other-user', session_id: otherSession }))
  }.signature`;
  fake.deps.auth = (path, method, data, token) =>
    path === '/verify'
      ? Promise.resolve({ status: 200, data: { access_token: wrongUserToken } })
      : original(path, method, data, token);
  const result = await fake.call('verify', { challenge_id: challengeId, code: '123456' });
  assertEquals(result.status, 502);
  assertEquals(fake.revoked, true);
  assertEquals(fake.consumed, false);
});
