import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const MIGRATIONS = path.join(ROOT, 'features/checkout/adapters/postgres/migrations');
const SOCKET_LIMIT = 100;
const TOOLS = ['initdb', 'pg_ctl', 'psql', 'createdb'];
const LOOPBACK_HOSTS = ['127.0.0.1', 'localhost', '[::1]'];

export class HarnessError extends Error {
  constructor(message) {
    super(message.startsWith('HARNESS: ') ? message : `HARNESS: ${message}`);
    this.name = 'HarnessError';
  }
}

export class AppFailure extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = 'AppFailure';
  }
}

export const credentialPattern =
  /(DATABASE_URL|NEON|STRIPE|CLOUDFLARE|^CF_|SANITY|RESEND|ALLEKURIER|TERYT|BETTER_AUTH|TURSO|SESSION_SECRET|CRON_SECRET|AWS_|GOOGLE|QUOTE_SECRET)/i;

function isDirectory(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function isExecutable(p) {
  try {
    fs.accessSync(p, fs.constants.X_OK);
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

export function assertIsolated(env = process.env, opts = {}) {
  const bin = env.CHECKOUT_PROOF_PG_BIN;
  if (!bin || !path.isAbsolute(bin) || !isDirectory(bin)) {
    throw new HarnessError('CHECKOUT_PROOF_PG_BIN must be an absolute directory of PostgreSQL 16 binaries');
  }
  for (const tool of TOOLS) {
    if (!isExecutable(path.join(bin, tool))) throw new HarnessError(`CHECKOUT_PROOF_PG_BIN lacks executable ${tool}`);
  }
  let version;
  try {
    version = execFileSync(path.join(bin, 'postgres'), ['--version'], { encoding: 'utf8' });
  } catch (e) {
    throw new HarnessError(`postgres --version failed in CHECKOUT_PROOF_PG_BIN: ${e.message}`);
  }
  if (!/\(PostgreSQL\) 16(?![0-9])/.test(version)) {
    throw new HarnessError(`PostgreSQL 16 required, got: ${version.trim()}`);
  }
  for (const name of Object.keys(env)) {
    if (credentialPattern.test(name)) throw new HarnessError(`credential variable present: ${name}`);
  }
  const urlPattern = /([a-z][a-z0-9+.-]*):\/\/([^/?#\s]*)/gi;
  for (const [name, value] of Object.entries(env)) {
    for (const m of String(value ?? '').matchAll(urlPattern)) {
      const authority = m[2].slice(m[2].lastIndexOf('@') + 1);
      const host = authority.startsWith('[')
        ? authority.slice(0, authority.indexOf(']') + 1)
        : authority.replace(/:\d*$/, '');
      if (host !== '' && !LOOPBACK_HOSTS.includes(host)) {
        throw new HarnessError(`remote URL in ${name} (host ${host}) is refused`);
      }
    }
  }
  const interfaces = opts.interfaces ?? os.networkInterfaces();
  for (const entry of Object.values(interfaces).flat()) {
    if (entry && entry.internal === false) throw new HarnessError('routed network present: run under `unshare -rn`');
  }
}

export function assertFixtures(dir, names) {
  const missing = names.filter((name) => !fs.existsSync(path.join(dir, name)));
  if (missing.length > 0) throw new HarnessError(`missing fixtures in ${dir}: ${missing.join(', ')}`);
}

export function cleanEnv(env = process.env, extra = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-home-'));
  const out = { HOME: home };
  for (const key of ['PATH', 'LANG', 'TMPDIR']) {
    if (env[key] !== undefined) out[key] = env[key];
  }
  return { ...out, ...extra };
}

function pgBin() {
  const bin = process.env.CHECKOUT_PROOF_PG_BIN;
  if (!bin) throw new HarnessError('CHECKOUT_PROOF_PG_BIN is not set');
  return bin;
}

function runTool(bin, tool, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(path.join(bin, tool), args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      out += d;
    });
    child.stderr.on('data', (d) => {
      err += d;
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve({ out, err });
      else reject(new HarnessError(`${tool} exited ${code}: ${(err || out).trim()}`));
    });
  });
}

export async function startCluster() {
  const bin = pgBin();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-'));
  const data = path.join(dir, 'data');
  const socketDir = path.join(dir, 'sock');
  const log = path.join(dir, 'pg.log');
  try {
    fs.mkdirSync(socketDir);
    if (path.join(socketDir, '.s.PGSQL.5432').length >= SOCKET_LIMIT) {
      throw new HarnessError('socket path too long for a unix socket');
    }
    await runTool(bin, 'initdb', ['-D', data, '-U', 'proof_admin', '--auth=trust', '-E', 'UTF8', '--no-sync']);
    await runTool(bin, 'pg_ctl', [
      'start', '-w', '-D', data, '-l', log,
      '-o',
      `-c listen_addresses='' -c unix_socket_directories=${socketDir} -c fsync=off -c synchronous_commit=off -c max_connections=40`,
    ]);
  } catch (e) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw e;
  }
  const stop = async () => {
    try {
      await runTool(bin, 'pg_ctl', ['stop', '-m', 'immediate', '-w', '-D', data]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
  return { dir, socketDir, bin, stop };
}

export class Session {
  constructor({ socketDir, db, role }) {
    this.closed = false;
    this.seq = 0;
    this.pending = null;
    this.outBuf = '';
    this.errBuf = '';
    this.queue = Promise.resolve();
    this.child = spawn(
      path.join(pgBin(), 'psql'),
      ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=0', '-h', socketDir, '-d', db, '-U', role],
      { stdio: ['pipe', 'pipe', 'pipe'] },
    );
    this.child.stdout.setEncoding('utf8');
    this.child.stderr.setEncoding('utf8');
    this.child.stdout.on('data', (d) => {
      this.outBuf += d;
      this.settle();
    });
    this.child.stderr.on('data', (d) => {
      this.errBuf += d;
      this.settle();
    });
    this.child.on('error', (e) => this.fail(new HarnessError(`psql failed: ${e.message}`)));
    this.child.stdin.on('error', (e) => this.fail(new HarnessError(`psql input failed: ${e.message}`)));
    this.exited = new Promise((resolve) => {
      this.child.on('close', (code) => {
        this.closed = true;
        this.fail(new HarnessError(`psql session ended (exit ${code})`));
        resolve();
      });
    });
  }

  fail(error) {
    const p = this.pending;
    if (!p) return;
    this.pending = null;
    p.reject(error);
  }

  settle() {
    const p = this.pending;
    if (!p) return;
    const marker = `__END_${p.n}\n`;
    const oi = this.outBuf.indexOf(marker);
    const ei = this.errBuf.indexOf(marker);
    if (oi < 0 || ei < 0) return;
    const out = this.outBuf.slice(0, oi);
    const err = this.errBuf.slice(0, ei);
    this.outBuf = this.outBuf.slice(oi + marker.length);
    this.errBuf = this.errBuf.slice(ei + marker.length);
    this.pending = null;
    p.resolve({ out, err });
  }

  exec(sqlText) {
    if (this.closed) return Promise.reject(new HarnessError('session is closed'));
    const n = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending = { n, resolve, reject };
      this.child.stdin.write(`${sqlText}\n;\n\\echo __END_${n}\n\\warn __END_${n}\n`);
    });
  }

  run(sqlText) {
    const next = this.queue.then(() => this.exec(sqlText));
    this.queue = next.catch(() => {});
    return next;
  }

  async json(sqlText) {
    const { out, err } = await this.run(sqlText);
    if (/^ERROR:/m.test(err)) throw new Error(err.trim());
    const line = out.split('\n').map((l) => l.trim()).filter(Boolean).at(-1);
    if (line === undefined) throw new Error(`query produced no output: ${err.trim()}`);
    return JSON.parse(line);
  }

  rows(selectText) {
    const body = selectText.trim().replace(/;\s*$/, '');
    return this.json(`select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from (${body}) t;`);
  }

  async pid() {
    return (await this.rows('select pg_backend_pid() as pid'))[0].pid;
  }

  async close() {
    if (!this.closed) this.child.stdin.end('\\q\n');
    await this.exited;
  }
}

async function withSession(cluster, db, role, fn) {
  const session = new Session({ socketDir: cluster.socketDir, db, role });
  try {
    return await fn(session);
  } finally {
    await session.close();
  }
}

async function expectOk(promise, what) {
  const { err } = await promise;
  if (/^ERROR:/m.test(err)) throw new HarnessError(`${what}: ${err.trim()}`);
}

export async function applyMigrations(cluster, db) {
  const files = fs.existsSync(MIGRATIONS)
    ? fs.readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
    : [];
  if (files.length === 0) throw new AppFailure('MISSING migrations');
  for (const file of files) {
    try {
      await runTool(cluster.bin, 'psql', [
        '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-1',
        '-h', cluster.socketDir, '-U', 'proof_admin', '-d', db,
        '-f', path.join(MIGRATIONS, file),
      ]);
    } catch (e) {
      throw new AppFailure(`migration ${file} failed: ${e.message}`, { cause: e });
    }
  }
}

const templates = new WeakMap();

async function buildTemplate(cluster) {
  await withSession(cluster, 'postgres', 'proof_admin', (s) =>
    expectOk(s.run('create database tmpl_checkout;'), 'create template database'),
  );
  await applyMigrations(cluster, 'tmpl_checkout');
}

class Db {
  constructor(cluster, name) {
    this.cluster = cluster;
    this.name = name;
    this.sessions = new Set();
    this.admin = this.track(new Session({ socketDir: cluster.socketDir, db: name, role: 'proof_admin' }));
    this.sql = sqlPort(this);
  }

  track(session) {
    this.sessions.add(session);
    return session;
  }

  async appSession() {
    const session = this.track(new Session({ socketDir: this.cluster.socketDir, db: this.name, role: 'proof_admin' }));
    await expectOk(session.run('set role checkout_app;'), 'set role checkout_app');
    return session;
  }

  async drop() {
    for (const session of this.sessions) await session.close();
    this.sessions.clear();
    await withSession(this.cluster, 'postgres', 'proof_admin', (s) =>
      expectOk(s.run(`drop database if exists ${this.name} with (force);`), 'drop database'),
    );
  }
}

export async function createDatabase(cluster) {
  let ready = templates.get(cluster);
  if (!ready) {
    ready = buildTemplate(cluster);
    templates.set(cluster, ready);
  }
  await ready;
  const name = `chk_${crypto.randomBytes(6).toString('hex')}`;
  await withSession(cluster, 'postgres', 'proof_admin', (s) =>
    expectOk(s.run(`create database ${name} template tmpl_checkout;`), 'create database'),
  );
  return new Db(cluster, name);
}

export async function withDb(cluster, fn) {
  const db = await createDatabase(cluster);
  try {
    return await fn(db);
  } finally {
    await db.drop();
  }
}

function literal(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new HarnessError('non-finite number parameter');
    return value < 0 ? `(${value})` : String(value);
  }
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  let text;
  if (typeof value === 'string') text = value;
  else if (typeof value === 'object') text = JSON.stringify(value);
  else throw new HarnessError(`unsupported parameter type ${typeof value}`);
  if (text.includes('\u0000')) throw new HarnessError('NUL byte in parameter');
  return `'${text.replaceAll("'", "''")}'`;
}

function bindParams(text, params) {
  return text.replace(/\$(\d+)/g, (_, digits) => {
    const index = Number(digits) - 1;
    if (index < 0 || index >= params.length) throw new HarnessError(`parameter $${digits} not supplied`);
    return literal(params[index]);
  });
}

export function sqlPort(db) {
  let session;
  return async (text, params = []) => {
    session ??= db.appSession();
    const s = await session;
    return s.rows(bindParams(text, params));
  };
}

export async function waitForLockWait(admin, pid, { limitMs = 10000 } = {}) {
  if (!Number.isInteger(pid)) throw new HarnessError(`invalid pid ${pid}`);
  const deadline = Date.now() + limitMs;
  for (;;) {
    const rows = await admin.rows(`select wait_event_type from pg_stat_activity where pid = ${pid}`);
    if (rows[0]?.wait_event_type === 'Lock') return;
    if (Date.now() >= deadline) throw new HarnessError(`pid ${pid} did not wait on a Lock within ${limitMs} ms`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

export async function loadProd(repoRelPath) {
  const file = path.join(ROOT, repoRelPath);
  if (!fs.existsSync(file)) throw new AppFailure(`MISSING ${repoRelPath}`);
  const specifier = pathToFileURL(file).href;
  try {
    return await import(specifier);
  } catch (e) {
    throw new AppFailure(`${repoRelPath} failed to load: ${e.message}`, { cause: e });
  }
}

export function evidence(name, data) {
  const dir = process.env.CHECKOUT_PROOF_OUT;
  if (!dir) return;
  fs.writeFileSync(path.join(dir, `${name}.json`), `${JSON.stringify(data, null, 2)}\n`);
}
