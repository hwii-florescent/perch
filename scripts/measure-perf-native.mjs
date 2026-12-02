#!/usr/bin/env node
// The native client's side of the measurements, against a private core (see measure-perf.mjs):
//
//   node scripts/measure-perf-native.mjs <vt|echo|start|all> [--out results.json]
//
//   vt     parser time on the same ASCII and ANSI streams: the daemon's screen, the client's terminal, and with
//          a frame read per chunk (examples/measure_terminal vt)
//   echo   a key into the client's terminal view to the frame that shows it, idle and with another terminal
//          flooding (examples/measure_terminal echo)
//   start  the offscreen client (examples/measure_offscreen: the same workspace, mods and core connection, drawn by
//          GPUI's headless Metal renderer) from process start to its first frame and to the end of a script that
//          opens a terminal tab; cold = a fresh HOME, warm = the next launches on that HOME
//
// Build first: cargo build --release -p perch-native --examples --features test-mode (the offscreen client's script needs
// test mode, which a release build honours only with that feature).
//
// env: PERCH_BIN_DIR (target/release)  RUNS (7)  ECHO_SAMPLES (300)  FLOOD_MIB (64)
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { Stack, environment, makeFlood, stats, openShell, type, tap } from './measure-perf.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = process.env.PERCH_BIN_DIR || path.join(ROOT, 'target/release');
const num = (n, d) => Number(process.env[n] || d);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function run(cmd, args, env) {
  const r = spawnSync(cmd, args, { env, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 600000 });
  if (r.status !== 0) throw new Error(cmd + ' ' + args.join(' ') + ' failed: ' + r.stderr + r.stdout);
  return r.stdout.trim().split('\n');
}

async function vtSuite() {
  const MIB = num('FLOOD_MIB', 64);
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || '/tmp'), 'perch-perf-vt-'));
  try {
    const out = {};
    for (const [kind, mib] of [['ascii', MIB], ['ansi', Math.max(4, MIB / 4)]]) {
      const f = makeFlood(dir, kind, mib * 2 ** 20);
      out[kind] = run(path.join(BIN, 'examples/measure_terminal'), ['vt', f.file, '100', '30', '32768'], { PATH: process.env.PATH });
    }
    return out;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

async function echoSuite() {
  const N = String(num('ECHO_SAMPLES', 300));
  const s = new Stack('nativeecho');
  try {
    await s.start();
    const env = s.env();
    const idle = run(path.join(BIN, 'examples/measure_terminal'), ['echo', N], env);
    const flood = run(path.join(BIN, 'examples/measure_terminal'), ['echo', N, 'flood'], env);
    return { idle, flood };
  } finally { await s.stop(); }
}

// Starts the offscreen client and resolves the times (ms from spawn) of the lines it prints.
function launch(s, script) {
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    const child = spawn(path.join(BIN, 'examples/measure_offscreen'), [], {
      env: { ...s.env(), PERCH_NATIVE_TEST: '1', PERCH_NATIVE_SIZE: '1280x800', ...(script ? { PERCH_NATIVE_SCRIPT: script } : {}) },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    const marks = {}; let buf = '';
    const done = () => { child.kill('SIGTERM'); };
    child.stderr.on('data', (d) => {
      buf += d; let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        const at = performance.now() - t0;
        if (/first frame/.test(line)) marks.firstFrameMs = at;
        if (/step 1 done/.test(line)) marks.step1Ms = at;
        if (/script done/.test(line)) marks.scriptDoneMs = at;
        // The first frame is drawn after the script's steps have run (they run while the loop parks), so wait for both.
        if (marks.firstFrameMs !== undefined && (!script || marks.scriptDoneMs !== undefined)) done();
      }
    });
    child.on('exit', () => resolve(marks));
    setTimeout(() => { child.kill('SIGKILL'); reject(new Error('the client did not finish its script in 60 s; saw ' + JSON.stringify(marks))); }, 60000);
  });
}

async function startSuite() {
  const RUNS = num('RUNS', 7);
  const s = new Stack('nativestart');
  try {
    await s.start();
    const c = await s.connect();
    const t = await openShell(c);
    const tp = tap(c, t); type(c, t, 'echo ready-$((6*7))\n'); await tp.waitFor(/ready-42/); tp.off();
    const rows = [];
    for (let i = 0; i < RUNS + 1; i++) rows.push(await launch(s, 'open ' + t.sessionId));
    // Without a script: process start to the first frame of the empty workspace (the shell's session is not opened).
    const bare = []; for (let i = 0; i < RUNS + 1; i++) bare.push(await launch(s, ''));
    const keys = ['firstFrameMs', 'step1Ms', 'scriptDoneMs'];
    const dist = (rs) => Object.fromEntries(keys.map((k) => [k, stats(rs.map((r) => r[k]).filter((x) => x != null))]));
    c.close();
    return { cold: rows[0], warm: dist(rows.slice(1)), coldFirstFrameNoScript: bare[0].firstFrameMs, warmFirstFrameNoScript: stats(bare.slice(1).map((r) => r.firstFrameMs)), warmRuns: RUNS,
      note: 'cold = the first launch on a fresh HOME (nothing cached by the client); warm = the next launches. The core and the shell are already running. Offscreen: no window, no display needed.' };
  } finally { await s.stop(); }
}

const suites = { vt: vtSuite, echo: echoSuite, start: startSuite };
const name = process.argv[2];
const outIdx = process.argv.indexOf('--out');
const names = name === 'all' ? Object.keys(suites) : [name];
if (!names.every((n) => suites[n])) { console.error('usage: node scripts/measure-perf-native.mjs <vt|echo|start|all> [--out file.json]'); process.exit(2); }
const result = { environment: environment() };
for (const n of names) result[n] = await suites[n]();
const text = JSON.stringify(result, null, 2);
if (outIdx > 0) fs.writeFileSync(process.argv[outIdx + 1], text + '\n'); else console.log(text);
process.exit(0);
