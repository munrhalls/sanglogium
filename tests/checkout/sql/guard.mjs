// Preloaded with --import into every proof process. Blocks every network target
// except loopback and unix sockets, before any connection or DNS query, and logs
// each blocked attempt to CHECKOUT_PROOF_BLOCKED_LOG as one JSON line.
import { appendFileSync } from 'node:fs';
import dns from 'node:dns';
import net from 'node:net';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const emptyModule = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), 'empty.mjs')).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'server-only') return { url: emptyModule, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);
let expecting = 0;

function blocked(target) {
  const log = process.env.CHECKOUT_PROOF_BLOCKED_LOG;
  if (log) appendFileSync(log, `${JSON.stringify({ target, expected: expecting > 0 })}\n`);
  return new Error(`BLOCKED external connection: ${target}`);
}

function isLocalHost(host) {
  return host === undefined || host === null || host === '' || LOOPBACK.has(host);
}

const originalConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function guardedConnect(...args) {
  const first = args[0];
  const isUnix =
    (typeof first === 'string' && !/^\d+$/.test(first)) ||
    (first !== null && typeof first === 'object' && first.path !== undefined);
  if (!isUnix) {
    const host = first !== null && typeof first === 'object' ? first.host : args[1];
    if (!isLocalHost(typeof host === 'string' ? host : undefined)) throw blocked(String(host));
  }
  return originalConnect.apply(this, args);
};

const DNS_NAMES = [
  'lookup', 'resolve', 'resolve4', 'resolve6', 'resolveAny', 'resolveCaa', 'resolveCname',
  'resolveMx', 'resolveNaptr', 'resolveNs', 'resolvePtr', 'resolveSoa', 'resolveSrv',
  'resolveTxt', 'reverse',
];

for (const name of DNS_NAMES) {
  const original = dns[name];
  if (typeof original !== 'function') continue;
  dns[name] = function guardedDns(host, ...rest) {
    if (!isLocalHost(host)) throw blocked(String(host));
    return original.call(this, host, ...rest);
  };
}

const promises = dns.promises;
for (const name of DNS_NAMES) {
  const original = promises[name];
  if (typeof original !== 'function') continue;
  promises[name] = function guardedDnsPromise(host, ...rest) {
    if (!isLocalHost(host)) return Promise.reject(blocked(String(host)));
    return original.call(this, host, ...rest);
  };
}

const originalFetch = globalThis.fetch;
globalThis.fetch = async function guardedFetch(input, init) {
  const raw = input instanceof URL ? input.href : typeof input === 'string' ? input : input.url;
  const host = new URL(raw).hostname.replace(/^\[|\]$/g, '');
  if (!isLocalHost(host)) throw blocked(host);
  return originalFetch(input, init);
};

globalThis.__proofGuard = {
  async expectBlocked(fn) {
    expecting += 1;
    try {
      return await fn();
    } finally {
      expecting -= 1;
    }
  },
};
