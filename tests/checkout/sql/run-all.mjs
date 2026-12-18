import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HarnessError, assertFixtures, assertIsolated, cleanEnv } from './harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
const FIXTURES = path.join(HERE, 'fixtures');

function tapTotals(output) {
  const totals = {};
  for (const m of output.matchAll(/^# (tests|pass|fail|skipped|todo|cancelled) (\d+)\s*$/gm)) {
    totals[m[1]] = Number(m[2]);
  }
  return totals;
}

function blockedCounts(file) {
  const counts = { unexpected: 0, expected: 0 };
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    if (JSON.parse(line).expected) counts.expected += 1;
    else counts.unexpected += 1;
  }
  return counts;
}

function runTests(files, env) {
  return new Promise((resolve, reject) => {
    const args = [
      '--experimental-strip-types',
      '--import', path.join(ROOT, 'tools/alias-loader.mjs'),
      '--import', path.join(HERE, 'guard.mjs'),
      '--test', '--test-concurrency=1', '--test-reporter=tap',
      ...files.map((f) => path.join(HERE, f)),
    ];
    const child = spawn(process.execPath, args, { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      output += chunk;
      process.stdout.write(chunk);
    });
    child.stderr.on('data', (chunk) => {
      output += chunk;
      process.stderr.write(chunk);
    });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, output }));
  });
}

async function main() {
  assertIsolated(process.env);

  const available = fs.readdirSync(HERE).filter((f) => f.endsWith('.test.ts')).sort();
  const names = process.argv.slice(2);
  const selected = names.length === 0 ? available : names.map((n) => `${n}.test.ts`);
  if (selected.length === 0) throw new HarnessError('zero test files selected');

  for (const file of selected) {
    if (!available.includes(file)) throw new HarnessError(`no test file ${file}`);
    const head = fs.readFileSync(path.join(HERE, file), 'utf8').split('\n').slice(0, 10);
    const fixtureLine = head.find((l) => /^\/\/ fixtures: .+$/.test(l.trimEnd()));
    if (fixtureLine === undefined || !head.some((l) => /^\/\/ design: P\d+\s*$/.test(l))) {
      throw new HarnessError(`${file} lacks the // fixtures: or // design: header`);
    }
    const listed = fixtureLine.slice('// fixtures:'.length).trim();
    const fixtures = listed === 'none' ? [] : listed.split(',').map((s) => s.trim()).filter(Boolean);
    assertFixtures(FIXTURES, fixtures);
  }

  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-out-'));
  const blockedLog = path.join(out, 'blocked.jsonl');
  fs.writeFileSync(blockedLog, '');
  const env = cleanEnv(process.env, {
    CHECKOUT_PROOF_PG_BIN: process.env.CHECKOUT_PROOF_PG_BIN,
    CHECKOUT_PROOF_OUT: out,
    CHECKOUT_PROOF_BLOCKED_LOG: blockedLog,
  });
  try {
    const { code, output } = await runTests(selected, env);
    const totals = tapTotals(output);
    const blocked = blockedCounts(blockedLog);
    console.log(`blocked external requests: unexpected=${blocked.unexpected} expected=${blocked.expected}`);
    const harnessLine = /^HARNESS:/m.test(output);
    const clean =
      code === 0 &&
      (totals.tests ?? 0) > 0 &&
      (totals.fail ?? 0) === 0 &&
      (totals.skipped ?? 0) === 0 &&
      (totals.todo ?? 0) === 0 &&
      (totals.cancelled ?? 0) === 0 &&
      blocked.unexpected === 0;
    if (clean && !harnessLine) process.exitCode = 0;
    else if (harnessLine || (totals.tests ?? 0) === 0) process.exitCode = 2;
    else process.exitCode = 1;
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
    fs.rmSync(env.HOME, { recursive: true, force: true });
  }
}

main().catch((e) => {
  if (e instanceof HarnessError) {
    console.log(e.message);
    process.exitCode = 2;
    return;
  }
  console.error(e);
  process.exitCode = 1;
});
