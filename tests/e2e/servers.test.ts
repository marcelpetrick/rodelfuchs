// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { connect } from 'node:net';
import { test } from 'node:test';
import { startBarrier } from '#e2e/servers';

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
