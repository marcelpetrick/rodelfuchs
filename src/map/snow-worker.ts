// SPDX-License-Identifier: GPL-3.0-or-later
// Entry point of the web worker of the snow map. It has no network access of its own: the page
// loads the heights, because its security policy does not cover a worker.
import { createSnowHost, type SnowRequest } from './snow-calculator';

const handle = createSnowHost((response) => {
  const picture = 'result' in response && response.result instanceof Uint8ClampedArray;
  self.postMessage(response, {
    transfer: picture ? [(response.result as Uint8ClampedArray<ArrayBuffer>).buffer] : [],
  });
});

self.addEventListener('message', (event: MessageEvent<SnowRequest>) => {
  void handle(event.data);
});
