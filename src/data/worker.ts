// SPDX-License-Identifier: GPL-3.0-or-later
// Entry point of the web worker.
import { browserDeps, createHost, type Request, type Response } from './protocol';

const post = (response: Response): void => {
  self.postMessage(response);
};
const handle = createHost(browserDeps(), post);

self.addEventListener('message', (event: MessageEvent<Request>) => {
  void handle(event.data);
});
post({ id: 0, type: 'ready' });
