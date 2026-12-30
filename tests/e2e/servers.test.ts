// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { connect } from 'node:net';
import { test } from 'node:test';
import { listen, startBarrier, startUpstream, stop } from '#e2e/servers';

test('a server never gets the port of an earlier one, whose settings the browser still has', async () => {
  const first = await listen(() => undefined);
  await stop(first.server);
  // The system may hand out the same port again.
  const offers = [first.port, 0];
  const second = await listen(
    () => undefined,
    () => offers.shift() ?? 0,
  );
  await stop(second.server);
  assert.equal(offers.length, 0);
  assert.notEqual(second.port, first.port);
});

test('the barrier survives a browser that drops its connection', async () => {
  const barrier = await startBarrier();
  const [host = '', port = ''] = barrier.address.split(':');
  await new Promise<void>((resolve) => {
    const socket = connect(Number(port), host, () => {
      socket.write('CONNECT example.org:443 HTTP/1.1\r\nHost: example.org:443\r\n\r\n', () => {
        // Sends a reset, like a browser that ends while an answer is on its way.
        socket.resetAndDestroy();
        resolve();
      });
    });
  });
  await new Promise((resolve) => setTimeout(resolve, 200));
  await barrier.close();
  assert.deepEqual(barrier.refused, ['example.org']);
});

test('a source offers a cookie only to a script, and notes a cookie that comes back', async () => {
  const upstream = await startUpstream();
  const ask = (headers: Record<string, string>): Promise<string[] | undefined> =>
    new Promise((resolve, reject) => {
      const host = `wiski.tirol.gv.at.localhost:${upstream.port}`;
      const options = { host: '127.0.0.1', port: upstream.port, headers: { host, ...headers } };
      request(options, (answer) => {
        answer.resume();
        resolve(answer.headers['set-cookie']);
      })
        .on('error', reject)
        .end();
    });
  // Only a request of a script names its origin, a plain picture does not.
  const script = { origin: 'http://127.0.0.1' };
  try {
    assert.equal(await ask(script), undefined);
    upstream.offersCookies = true;
    assert.equal(await ask({}), undefined);
    assert.deepEqual(upstream.offered, []);
    assert.equal((await ask(script))?.length, 2);
    assert.deepEqual(upstream.offered, ['wiski.tirol.gv.at']);
    assert.deepEqual(upstream.cookies, []);
    await ask({ ...script, cookie: 'e2e-plain=1' });
    assert.deepEqual(upstream.cookies, ['wiski.tirol.gv.at: e2e-plain=1']);
  } finally {
    await upstream.close();
  }
});
