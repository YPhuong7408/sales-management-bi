import {test} from 'node:test';
import assert from 'node:assert/strict';
import {authRequest} from './src/authRequest.mjs';

test('session reads recover from an empty Vite 500 and network outage', async t => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    if (calls === 1) return new Response('', {status:500});
    if (calls === 2) throw new TypeError('offline');
    return Response.json({signedOut:true});
  });
  assert.deepEqual(await authRequest('mode'), {signedOut:true});
  assert.equal(calls, 3);
});

test('no retry on anonymous session or password submit', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async (_, options) =>
    new Response('', {status:options.method === 'POST' ? 502 : 401}));
  await assert.rejects(authRequest('me'), {status:401});
  await assert.rejects(authRequest('login', {}), {status:502, connectionFailed:true});
  assert.equal(fetch.mock.callCount(), 2);
});
