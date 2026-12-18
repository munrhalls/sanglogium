// fixtures: none
// design: P0
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { HarnessError, Session, assertFixtures, assertIsolated, cleanEnv, startCluster } from './harness.mjs';

type Guard = { expectBlocked: (fn: () => Promise<void>) => Promise<void> };

const REAL_BIN = process.env.CHECKOUT_PROOF_PG_BIN ?? '';

function isHarnessError(match: RegExp) {
  return (e: unknown) => e instanceof HarnessError && match.test(e.message);
}

test('P0 assertIsolated refuses a remote URL, a credential variable, a missing binary dir and a routed interface', () => {
  assert.throws(
    () => assertIsolated({ CHECKOUT_DATABASE_URL: 'postgres://u:p@db.example.invalid/x', CHECKOUT_PROOF_PG_BIN: REAL_BIN }),
    isHarnessError(/credential|remote/i),
  );
  assert.throws(
    () => assertIsolated({ STRIPE_SECRET_KEY: 'k', CHECKOUT_PROOF_PG_BIN: REAL_BIN }),
    isHarnessError(/credential|remote/i),
  );
  assert.throws(() => assertIsolated({}), isHarnessError(/CHECKOUT_PROOF_PG_BIN/));
  assert.throws(
    () => assertIsolated({ CHECKOUT_PROOF_PG_BIN: REAL_BIN }, { interfaces: { eth0: [{ internal: false }] } }),
    isHarnessError(/routed network/),
  );
});

test('P0 assertFixtures throws and names each missing fixture', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'p0-fixtures-'));
  try {
    assert.throws(() => assertFixtures(dir, ['catalog.mjs']), isHarnessError(/catalog\.mjs/));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('P0 cleanEnv drops every variable outside the allowlist', () => {
  const env = cleanEnv({ PATH: '/x', STRIPE_SECRET_KEY: 'k', HOME: '/h' });
  try {
    assert.equal(env.STRIPE_SECRET_KEY, undefined);
    assert.equal(env.PATH, '/x');
  } finally {
    fs.rmSync(env.HOME, { recursive: true, force: true });
  }
});

test('P0 guard rejects a remote fetch and connect as BLOCKED, and a missing local socket fails with ENOENT', async () => {
  const guard = (globalThis as unknown as { __proofGuard: Guard }).__proofGuard;
  await guard.expectBlocked(async () => {
    await assert.rejects(fetch('https://api.stripe.invalid/v1/x'), /BLOCKED/);
    assert.throws(() => net.connect(443, 'stripe.invalid'), /BLOCKED/);
  });
  const missing = path.join(os.tmpdir(), `p0-missing-${process.pid}`, '.s.PGSQL.5432');
  const code = await new Promise<string | undefined>((resolve) => {
    const socket = net.connect(missing);
    socket.on('error', (e: NodeJS.ErrnoException) => resolve(e.code));
  });
  assert.equal(code, 'ENOENT');
});

test('P0 a local cluster starts, answers one query over its socket and removes its directory on stop', async () => {
  const cluster = await startCluster();
  try {
    const session = new Session({ socketDir: cluster.socketDir, db: 'postgres', role: 'proof_admin' });
    try {
      assert.deepEqual(await session.rows('select 1 as one'), [{ one: 1 }]);
    } finally {
      await session.close();
    }
  } finally {
    await cluster.stop();
  }
  assert.equal(fs.existsSync(cluster.dir), false);
});
