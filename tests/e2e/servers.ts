// SPDX-License-Identifier: GPL-3.0-or-later
// Three small servers on free ports of this computer:
// 1. the page under /rodelfuchs/, the way GitHub Pages serves it,
// 2. the data sources, with the answers of upstream.ts,
// 3. a proxy that refuses everything else and writes down who was asked.
//
// The page server changes "https://<source>" to "http://<source>.localhost:<port>"
// while it sends a file. The files in dist/ stay as they are. Browsers resolve
// every name under .localhost to this computer.
import { readFile } from 'node:fs/promises';
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, sep } from 'node:path';
import { SOURCES } from '#e2e/upstream';

export const PREFIX = '/rodelfuchs/';

const TYPES: Record<string, string> = {
  '.avif': 'image/avif',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp',
};
const REWRITTEN = new Set(['.html', '.js', '.json', '.webmanifest']);

/** The ports of this run. The browser keeps the settings of a page for each address. */
const usedPorts = new Set<number>();

/** Never on a port that this run used before: a test would find the settings of an earlier one. */
export async function listen(
  handler: RequestListener,
  pick = (): number => 0,
): Promise<{ server: Server; port: number }> {
  for (;;) {
    const server = createServer(handler);
    await new Promise<void>((resolve) => server.listen(pick(), '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    if (!usedPorts.has(port)) {
      usedPorts.add(port);
      return { server, port };
    }
    await stop(server);
  }
}

export function stop(server: Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections();
  });
}

/** One that any browser may keep, and one that also a page of another site could get. */
const COOKIES = ['e2e-plain=1; Path=/', 'e2e-foreign=1; Path=/; SameSite=None; Secure'];

export type Fault = 'http-500' | 'cut' | 'malformed';

export interface Upstream {
  port: number;
  /** Key: host of a source. */
  faults: Map<string, Fault>;
  /** Milliseconds until a source answers, by host. Real sources answer one after the other. */
  delays: Map<string, number>;
  /** false = every connection is cut, like a phone without a network. */
  online: boolean;
  /** Addresses that the page asked for, with their real host. */
  requests: string[];
  /** true = the sources try to set cookies. */
  offersCookies: boolean;
  /** Hosts whose answer offered a cookie. */
  offered: string[];
  /** Cookies that the browser sent to a source, with the host. */
  cookies: string[];
  close(): Promise<void>;
}

export async function startUpstream(): Promise<Upstream> {
  const { server, port } = await listen((request, response) => {
    const host = (request.headers.host ?? '').replace(/\.localhost:\d+$/, '');
    const name = Object.keys(SOURCES).find((key) => host === key || host.endsWith(`.${key}`));
    const source = name === undefined ? undefined : SOURCES[name];
    const url = new URL(request.url ?? '/', `https://${host}`);
    const fault = upstream.faults.get(name ?? '');
    if (!upstream.online || fault === 'cut') {
      request.socket.destroy();
      return;
    }
    upstream.requests.push(url.href);
    if (request.headers.cookie !== undefined)
      upstream.cookies.push(`${host}: ${request.headers.cookie}`);
    // Only a request of a script names its origin. With a plain picture the browser alone decides.
    const offers = upstream.offersCookies && request.headers.origin !== undefined;
    if (offers) upstream.offered.push(host);
    const headers = {
      ...(offers && { 'set-cookie': COOKIES }),
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'cache-control': 'no-store',
    };
    if (request.method === 'OPTIONS') {
      response.writeHead(204, headers).end();
    } else if (source === undefined || fault === 'http-500') {
      response.writeHead(source === undefined ? 404 : 500, headers).end();
    } else {
      const answer = source(url);
      setTimeout(
        () => {
          response.writeHead(200, { ...headers, 'content-type': answer.type });
          response.end(fault === 'malformed' ? '{"rows": [' : answer.body);
        },
        upstream.delays.get(name ?? '') ?? 0,
      );
    }
  });
  const upstream: Upstream = {
    port,
    faults: new Map(),
    delays: new Map(),
    online: true,
    requests: [],
    offersCookies: false,
    offered: [],
    cookies: [],
    close: () => stop(server),
  };
  return upstream;
}

/** Sends the addresses of the known sources to the local port. */
export function rewriteSources(text: string, port: number): string {
  const hosts = Object.keys(SOURCES)
    .map((host) => host.replaceAll('.', '\\.'))
    .join('|');
  // The first part covers "{s}." and "*." and plain names such as "a.".
  const pattern = new RegExp(
    `https://((?:(?:\\{s\\}|\\*|[a-z0-9-]+)\\.)?(?:${hosts}))(?![\\w.-])`,
    'g',
  );
  return text.replace(pattern, `http://$1.localhost:${port}`);
}

export interface Site {
  /** Page address, with the path /rodelfuchs/. */
  url: string;
  online: boolean;
  /** Paths that were asked for but do not exist. */
  missing: string[];
  /** Paths that the browser loaded as the script of a web worker. */
  workerScripts: string[];
  close(): Promise<void>;
}

/** Each site has its own port, so each test starts with empty browser storage. */
export async function startSite(
  folder: string,
  upstream: Upstream,
  mounts: Record<string, string> = {},
): Promise<Site> {
  function findFile(rawPath: string): string | null {
    let path: string;
    try {
      path = decodeURIComponent(new URL(rawPath, 'http://localhost').pathname);
    } catch {
      return null;
    }
    if (!path.startsWith(PREFIX)) return null;
    path = path.slice(PREFIX.length);
    if (path === '' || path.endsWith('/')) path += 'index.html';
    const mount = Object.entries(mounts).find(([name]) => path.startsWith(`${name}/`));
    const root = normalize(mount?.[1] ?? folder);
    const file = normalize(join(root, mount === undefined ? path : path.slice(mount[0].length)));
    return file.startsWith(root + sep) ? file : null;
  }

  const { server, port } = await listen((request, response) => {
    const path = request.url ?? '/';
    if (!site.online) {
      request.socket.destroy();
      return;
    }
    if (request.headers['sec-fetch-dest'] === 'worker') site.workerScripts.push(path);
    const file = findFile(path);
    const content = file === null ? Promise.reject(new Error('outside')) : readFile(file);
    content.then(
      (data) => {
        const extension = extname(file ?? '');
        response.writeHead(200, {
          'content-type': TYPES[extension] ?? 'application/octet-stream',
          'cache-control': 'no-cache',
        });
        response.end(
          REWRITTEN.has(extension) ? rewriteSources(data.toString('utf8'), upstream.port) : data,
        );
      },
      () => {
        // Browsers ask for this file at the root of a host on their own.
        if (path !== '/favicon.ico') site.missing.push(path);
        response.writeHead(404, { 'content-type': 'text/plain' }).end('404');
      },
    );
  });
  const site: Site = {
    url: `http://127.0.0.1:${port}${PREFIX}`,
    online: true,
    missing: [],
    workerScripts: [],
    close: () => stop(server),
  };
  return site;
}

/** Browsers call these on their own (updates, safe browsing). Not our page. */
const BROWSER_TRAFFIC =
  /(^|\.)(mozilla\.(com|net|org)|firefox\.com|google\.com|googleapis\.com|gstatic\.com|gvt1\.com)$/;

export interface Barrier {
  /** host:port, for the proxy setting of the browser. */
  address: string;
  /** Hosts that the page asked for although no answer is planned. */
  refused: string[];
  close(): Promise<void>;
}

/** Lets nothing through. A test run can never reach a live source by mistake. */
export async function startBarrier(): Promise<Barrier> {
  const refuse = (target: string): void => {
    const host = target.replace(/^https?:\/\//, '').replace(/[:/].*$/, '');
    if (!BROWSER_TRAFFIC.test(host)) barrier.refused.push(host);
  };
  const { server, port } = await listen((request, response) => {
    refuse(request.url ?? 'unknown');
    response.writeHead(403).end();
  });
  server.on('connect', (request, socket) => {
    // Node no longer watches this socket. A browser that quits may reset it at any time.
    socket.on('error', () => socket.destroy());
    refuse(request.url ?? 'unknown');
    socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
  });
  const barrier: Barrier = {
    address: `127.0.0.1:${port}`,
    refused: [],
    close: () => stop(server),
  };
  return barrier;
}
