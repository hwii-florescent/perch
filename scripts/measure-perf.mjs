#!/usr/bin/env node
// Performance measurements of the core and the terminal daemon on this machine, against a private
// core, daemon, database, hosts, settings and HOME. Nothing opens a window, takes focus or touches the
// installed app. Usage:
//
//   node scripts/measure-perf.mjs <suite> [--out results.json]
//
// suites: startup | terminals | echo | throughput | files | attach | all
// env:    PERCH_BIN_DIR (target/release)  RUNS (startup runs, 7)  ECHO_SAMPLES (300)
//         SETTLE (10 s)  IDLE_SECONDS (30)  FLOOD_MIB (64)  REPO (the repository measured by "files")
//
// Every number is a distribution (n, min, p50, p95, p99, max) or a count with its method; the header of
// each result names the commit, hardware and load. Release builds are expected (cargo build --release).
import { spawn, execFile, execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = process.env.PERCH_BIN_DIR || path.join(ROOT, 'target/release');
const CORE = path.join(BIN, 'perch-core');
const RUSAGE = path.join(ROOT, 'scripts/perf-audit/rusage.py');
const num = (name, fallback) => Number(process.env[name] || fallback);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.error('[measure-perf]', ...a);

export function stats(values) {
  const v = [...values].sort((a, b) => a - b);
  if (!v.length) return { n: 0 };
  const q = (p) => v[Math.min(v.length - 1, Math.ceil((p / 100) * v.length) - 1)];
  const round = (x) => Math.round(x * 100) / 100;
  return { n: v.length, min: round(v[0]), p50: round(q(50)), p95: round(q(95)), p99: round(q(99)), max: round(v[v.length - 1]) };
}

export function environment() {
  const sh = (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8' }).stdout.trim();
  return {
    date: new Date().toISOString(),
    commit: sh('git', ['-C', ROOT, 'rev-parse', '--short', 'HEAD']),
    model: sh('sysctl', ['-n', 'hw.model']),
    cpu: sh('sysctl', ['-n', 'machdep.cpu.brand_string']),
    cores: sh('sysctl', ['-n', 'hw.ncpu']),
    ramGiB: Math.round(Number(sh('sysctl', ['-n', 'hw.memsize'])) / 2 ** 30),
    macos: sh('sw_vers', ['-productVersion']),
    load: sh('uptime', []).replace(/.*load averages?: /, ''),
    node: process.version,
  };
}

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

const ps = () => spawnSync('ps', ['-axo', 'pid=,ppid=,rss=,command='], { encoding: 'utf8' }).stdout
  .split('\n').filter(Boolean).map((l) => { const m = l.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/); return m && { pid: +m[1], ppid: +m[2], rssKiB: +m[3], command: m[4] }; }).filter(Boolean);

export function descendants(root, table = ps()) {
  const out = []; const queue = [root];
  while (queue.length) { const p = queue.shift(); for (const r of table) if (r.ppid === p) { out.push(r); queue.push(r.pid); } }
  return out;
}

// A private stack: core + daemon + scratch state. stop() releases every shell it started and checks the daemon is gone.
const liveStacks = new Set();
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { log(sig + ': stopping what this run started'); for (const s of [...liveStacks]) await s.stop().catch(() => {}); process.exit(130); });

export class Stack {
  constructor(name, { keep = false, scratch } = {}) {
    this.name = name; this.keep = keep; liveStacks.add(this);
    this.dir = fs.realpathSync(scratch || fs.mkdtempSync(path.join(os.tmpdir(), 'perch-perf-' + name + '-')));
    for (const d of ['home', 'data', 'daemon', 'logs']) fs.mkdirSync(path.join(this.dir, d), { recursive: true });
    // An empty startup file keeps zsh from offering its first-run menu; a plain prompt keeps echo measurements simple.
    const rc = path.join(this.dir, 'home/.zshrc');
    if (!fs.existsSync(rc)) fs.writeFileSync(rc, "PS1='$ '\n");
  }
  env(extra = {}) {
    const d = this.dir;
    return {
      HOME: d + '/home', USER: os.userInfo().username, LOGNAME: os.userInfo().username, SHELL: '/bin/zsh', LANG: 'en_US.UTF-8',
      TMPDIR: process.env.TMPDIR || '/tmp/', PATH: '/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin',
      PERCH_DB: d + '/data/history.sqlite', PERCH_HOSTS: d + '/data/hosts.json', PERCH_DEVICES: d + '/data/devices.json',
      PERCHD_DIR: d + '/daemon', PERCH_SETTINGS: d + '/data/settings.json', PERCH_CLEANUP_OWNER: 'measure:' + d,
      PERCHD_IDLE_EXIT_SECS: '1', PERCH_SKIP_RELAY: '1', ...extra,
    };
  }
  // Starts the core and resolves once core.json is published and the port answers. Returns the seconds it took.
  async start() {
    fs.rmSync(path.join(this.dir, 'daemon/core.json'), { force: true });
    const port = await freePort();
    this.logFd = fs.openSync(path.join(this.dir, 'logs/core.log'), 'a');
    const t0 = performance.now();
    this.core = spawn(CORE, ['--headless'], { env: this.env({ PERCH_PORT: String(port) }), stdio: ['ignore', this.logFd, this.logFd] });
    this.core.on('exit', () => { this.exited = true; });
    const file = path.join(this.dir, 'daemon/core.json');
    let publishedMs = null;
    for (;;) {
      if (this.exited) throw new Error('the core exited while starting; see ' + this.dir + '/logs/core.log');
      if (publishedMs === null && fs.existsSync(file)) { try { this.address = JSON.parse(fs.readFileSync(file, 'utf8')); publishedMs = performance.now() - t0; } catch {} }
      if (publishedMs !== null) {
        const ok = await new Promise((res) => { const s = net.connect(this.address.port, '127.0.0.1', () => { s.destroy(); res(true); }); s.on('error', () => res(false)); });
        if (ok) break;
      }
      if (performance.now() - t0 > 60000) throw new Error('the core did not come up');
      await sleep(5);
    }
    this.startSeconds = { corePublished: publishedMs / 1000, portAnswers: (performance.now() - t0) / 1000 };
    return this.startSeconds;
  }
  url() { return 'ws://127.0.0.1:' + this.address.port + (this.address.basePath || '/') + 'ws'; }
  async connect() {
    const c = new Conn(this.url(), this.address.localToken);
    await c.open();
    return c;
  }
  daemonPid() {
    try { return Number(fs.readFileSync(path.join(this.dir, 'daemon/daemon-v1.pid'), 'utf8').trim()) || null; } catch { return null; }
  }
  // The same without blocking this process's event loop (a blocked reader is a slow consumer, and the core ends its connection).
  async processesAsync() {
    const { stdout } = await new Promise((resolve) => execFile('ps', ['-axo', 'pid=,ppid=,rss=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 }, (e, stdout) => resolve({ stdout })));
    const table = stdout.split('\n').filter(Boolean).map((l) => { const m = l.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/); return m && { pid: +m[1], ppid: +m[2], rssKiB: +m[3], command: m[4] }; }).filter(Boolean);
    const out = { core: table.find((r) => r.pid === this.core?.pid) || null, perchd: null, children: [] };
    const dpid = this.daemonPid();
    if (dpid) { out.perchd = table.find((r) => r.pid === dpid) || null; if (out.perchd) out.children = descendants(dpid, table); }
    return out;
  }
  // Core, daemon and the daemon's descendants (the shells and what they run), with RSS and kinds.
  processes() {
    const table = ps();
    const out = { core: null, perchd: null, children: [] };
    if (this.core?.pid) out.core = table.find((r) => r.pid === this.core.pid) || null;
    const dpid = this.daemonPid();
    if (dpid) { out.perchd = table.find((r) => r.pid === dpid) || null; if (out.perchd) out.children = descendants(dpid, table); }
    return out;
  }
  async stopCore() {
    if (this.core && !this.exited) {
      this.core.kill('SIGTERM');
      for (let i = 0; i < 100 && !this.exited; i++) await sleep(50);
      if (!this.exited) { log('core ignored SIGTERM'); this.core.kill('SIGKILL'); await sleep(200); }
    }
    this.exited = false;
  }
  async stop() {
    const owner = 'measure:' + this.dir;
    await this.stopCore();
    const dpid = this.daemonPid();
    // Whatever is still running under the daemon is this run's own; end it so release has nothing to wait for.
    if (dpid) for (const r of descendants(dpid)) { try { process.kill(r.pid, 'SIGKILL'); } catch {} }
    const tool = (...a) => spawnSync(CORE, ['__perchd', ...a, '--dir', this.dir + '/daemon', '--json'], { env: this.env(), encoding: 'utf8', timeout: 60000 });
    tool('release', '--owner', owner, '--reason', 'measurement teardown');
    tool('cleanup', '--yes');
    if (dpid) { for (let i = 0; i < 300; i++) { try { process.kill(dpid, 0); } catch { break; } await sleep(100); } try { process.kill(dpid, 0); log('daemon', dpid, 'is still running after 30 s'); } catch {} }
    for (const f of fs.readdirSync(this.dir + '/daemon')) if (f.endsWith('.plist')) spawnSync('launchctl', ['bootout', 'gui/' + os.userInfo().uid + '/' + f.replace(/\.plist$/, '')]);
    liveStacks.delete(this);
    if (!this.keep) fs.rmSync(this.dir, { recursive: true, force: true });
  }
}

// One WebSocket to the core. Node's WebSocket takes request headers as an option.
export class Conn {
  constructor(url, token) { this.url = url; this.token = token; this.seq = 0; this.waiters = []; this.listeners = new Set(); this.bytes = 0; this.frames = 0; this.early = new Map(); }
  open() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.url, { headers: { authorization: 'Bearer ' + this.token } });
      this.ws.onopen = () => resolve();
      this.ws.onerror = (e) => reject(new Error('websocket: ' + (e.message || 'error')));
      // The core ends a connection whose reader falls too far behind (ws_outbox.rs: "slow consumer: reconnect for replay").
      this.ws.onclose = (e) => { this.closedInfo = { code: e.code, reason: e.reason, afterBytes: this.bytes }; for (const l of this.listeners) l({ type: '__closed', ...this.closedInfo }, performance.now()); };
      this.ws.onmessage = (ev) => {
        const text = typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString();
        this.bytes += text.length; this.frames++;
        let m; try { m = JSON.parse(text); } catch { return; }
        const at = performance.now();
        if (m.type === 'terminal.data') { const e = this.early.get(m.terminalId) || ''; this.early.set(m.terminalId, (e + m.data).slice(-65536)); }
        for (const l of this.listeners) l(m, at);
        this.waiters = this.waiters.filter((w) => { if (w.pick(m)) { w.resolve(m); return false; } return true; });
      };
    });
  }
  send(frame) { this.ws.send(JSON.stringify(frame)); }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  wait(pick, ms = 30000, what = 'a reply') {
    return new Promise((resolve, reject) => {
      const w = { pick, resolve: (m) => { clearTimeout(t); resolve(m); } };
      const t = setTimeout(() => { this.waiters = this.waiters.filter((x) => x !== w); reject(new Error('timed out waiting for ' + what)); }, ms);
      this.waiters.push(w);
    });
  }
  // Sends a frame with a request id and returns the first frame carrying it (an error frame throws).
  async call(type, fields = {}, { ms = 30000, requestId = 'm' + ++this.seq } = {}) {
    const reply = this.wait((m) => m.requestId === requestId, ms, type);
    this.send({ type, requestId, ...fields });
    const m = await reply;
    if (m.type === 'error' || m.type === 'fs.error') throw new Error(type + ': ' + JSON.stringify(m).slice(0, 300));
    return m;
  }
  close() { try { this.ws.close(); } catch {} }
}

// A shell terminal on the core. open() returns the id and the replay; data callbacks see every terminal.data frame.
export async function openShell(conn, { cols = 100, rows = 30, cwd = null } = {}) {
  conn.send({ type: 'session.create', cwd, hostId: null });
  const created = await conn.wait((m) => m.type === 'session.created', 30000, 'session.created');
  const sessionId = created.sessionId;
  return { sessionId, ...(await attach(conn, sessionId, { cols, rows })) };
}

export async function attach(conn, sessionId, { cols = 100, rows = 30 } = {}) {
  // The core requires the view id to equal the request id.
  const viewId = 'v' + ++conn.seq;
  const t0 = performance.now();
  const opened = await conn.call('agent.terminal.open', { sessionId, providerId: 'terminal', viewId, cols, rows }, { requestId: viewId });
  const workspaceId = opened.status.key.workspaceId;
  const lease = async (channel) => {
    const r = await conn.call('agent.control.acquire', { sessionId, workspaceId, agentId: 'terminal', channel, ifUnowned: true });
    return r.lease ? r.lease.generation : null;
  };
  const input = await lease('input'); const resize = await lease('resize');
  return { terminalId: opened.terminalId, viewId, workspaceId, replay: opened.replay, input, resize, openMs: performance.now() - t0, sessionId };
}

export const type = (conn, t, data) => conn.send({ type: 'terminal.input', terminalId: t.terminalId, data, generation: t.input });
export const release = (conn, t) => conn.send({ type: 'agent.terminal.release', sessionId: t.sessionId, providerId: 'terminal', viewId: t.viewId });

// Collects the text a terminal prints; waitFor(re) resolves with {at, text} when the buffer matches.
export function tap(conn, t) {
  const state = { text: (conn.early.get(t.terminalId) || '').slice(-4096), bytes: 0, frames: 0, firstAt: null, lastAt: null, waiters: [] };
  const off = conn.on((m, at) => {
    if (m.type === '__closed') { for (const w of state.waiters.splice(0)) w.reject(new Error('the core closed the connection (' + m.code + ' ' + m.reason + ') after ' + m.afterBytes + ' bytes')); return; }
    if (m.type !== 'terminal.data' || m.terminalId !== t.terminalId) return;
    state.bytes += m.data.length; state.frames++; state.firstAt ??= at; state.lastAt = at;
    // Match the whole frame, not just the kept tail: one frame can be far longer than the tail.
    const full = state.text + m.data;
    state.text = full.slice(-4096);
    for (const w of state.waiters.slice()) if (w.re.test(full)) { state.waiters.splice(state.waiters.indexOf(w), 1); w.resolve({ at, text: full.slice(-4096) }); }
  });
  state.waitFor = (re, ms = 60000) => new Promise((resolve, reject) => {
    if (re.test(state.text)) return resolve({ at: performance.now(), text: state.text });
    const w = { re, resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); } };
    const timer = setTimeout(() => { state.waiters.splice(state.waiters.indexOf(w), 1); reject(new Error('timed out waiting for ' + re + '; saw ' + JSON.stringify(state.text.slice(-120)))); }, ms);
    state.waiters.push(w);
  });
  state.reset = () => { state.text = ''; };
  state.off = off;
  return state;
}

// CPU %, wakeups and footprint of process groups over a window (scripts/perf-audit/rusage.py).
export function rusage(seconds, groups) {
  const r = spawnSync('python3', ['-I', RUSAGE, String(seconds), ...groups.map((g) => g.join(','))], { encoding: 'utf8' });
  return r.stdout.trim().split('\n').map((line) => {
    const m = line.match(/cpu ([\d.]+)% wakeups ([\d.]+)\/s .*footprint ([\d.]+) MB/);
    return m ? { cpuPct: +m[1], wakeupsPerSec: +m[2], footprintMiB: +m[3] } : { raw: line };
  });
}

// ---- suites --------------------------------------------------------------------------------------

const SETTLE = num('SETTLE', 10), IDLE_SECONDS = num('IDLE_SECONDS', 30);
const marker = (n) => 'MK' + n;
// echo <a>$((b*c))</a>: the echoed command line shows "$((", the output shows the product, so only the output matches.
const probeCmd = (tag, a, b) => 'echo ' + tag + '-$((' + a + '*' + b + '))\n';
const probeRe = (tag, a, b) => new RegExp(tag + '-' + a * b + '\\r?\\n');

async function shellReady(conn, t) {
  // The first prompt is on the screen once an echo round trip works.
  const tp = tap(conn, t);
  type(conn, t, probeCmd('ready', 6, 7));
  await tp.waitFor(probeRe('ready', 6, 7), 30000);
  tp.off();
}

async function startupSuite() {
  const RUNS = num('RUNS', 7);
  const cold = [], warm = [];
  for (let i = 0; i < RUNS; i++) {
    const s = new Stack('cold');
    try {
      const t0 = performance.now();
      const started = await s.start();
      const c = await s.connect();
      const wsMs = performance.now() - t0;
      const snap = performance.now();
      c.send({ type: 'session.list' });
      await c.wait((m) => m.type === 'session.list', 10000, 'session.list');
      const listMs = performance.now() - snap;
      const t1 = performance.now();
      const t = await openShell(c);
      const tp = tap(c, t);
      type(c, t, probeCmd('first', 6, 7));
      await tp.waitFor(probeRe('first', 6, 7), 30000);
      const shellMs = performance.now() - t1;
      cold.push({ coreReadyMs: started.portAnswers * 1000, wsOpenMs: wsMs - started.portAnswers * 1000, sessionListMs: listMs, createOpenEchoMs: shellMs, totalMs: performance.now() - t0 });
      c.close();
    } finally { await s.stop(); }
  }
  // Warm: the shell keeps running in the daemon; the core restarts, reconnects and attaches the same shell.
  const s = new Stack('warm');
  try {
    await s.start();
    let c = await s.connect();
    const t = await openShell(c);
    await shellReady(c, t);
    const sessionId = t.sessionId;
    c.close();
    for (let i = 0; i < RUNS; i++) {
      await s.stopCore();
      const t0 = performance.now();
      const started = await s.start();
      c = await s.connect();
      const wsMs = performance.now() - t0;
      const t1 = performance.now();
      const a = await attach(c, sessionId);
      const attachMs = performance.now() - t1;
      const tp = tap(c, a);
      type(c, a, probeCmd('warm', 6, 7 + i));
      await tp.waitFor(probeRe('warm', 6, 7 + i), 30000);
      warm.push({ coreReadyMs: started.portAnswers * 1000, wsOpenMs: wsMs - started.portAnswers * 1000, attachMs, attachToEchoMs: performance.now() - t1, totalMs: performance.now() - t0 });
      tp.off(); release(c, a); c.close();
    }
  } finally { await s.stop(); }
  const dist = (rows) => Object.fromEntries(Object.keys(rows[0]).map((k) => [k, stats(rows.map((r) => r[k]))]));
  return { runs: RUNS, coldCoreToShell: dist(cold), warmReattachToShell: dist(warm),
    note: 'cold = a new scratch state each run (no database, no daemon); warm = the same daemon and shell, core restarted. OS file cache is not purged (needs root).' };
}

const CMD_LINES = (n, tag) => "awk 'BEGIN{for(i=1;i<=" + n + ";i++)printf \"perch scrollback line %06d the quick brown fox jumps over the lazy dog 0123456789\\n\",i}'; echo " + tag + "-$((" + n + "*0+7))\n";

async function sampleStack(s, label) {
  const p = s.processes();
  const pids = (r) => (r ? [r.pid] : []);
  const kids = p.children.map((r) => r.pid);
  const groups = [pids(p.core), pids(p.perchd), kids].filter((g) => g.length);
  const usage = groups.length ? rusage(IDLE_SECONDS, groups) : [];
  let u = 0;
  const row = { label, core: null, perchd: null, children: null, children_n: kids.length };
  if (p.core) row.core = { rssMiB: p.core.rssKiB / 1024, ...usage[u++] };
  if (p.perchd) row.perchd = { rssMiB: p.perchd.rssKiB / 1024, ...usage[u++] };
  if (kids.length) row.children = { rssMiB: p.children.reduce((a, r) => a + r.rssKiB, 0) / 1024, ...usage[u++] };
  const sum = (f) => [row.core, row.perchd, row.children].reduce((a, x) => a + (x?.[f] || 0), 0);
  row.aggregate = { rssMiB: sum('rssMiB'), footprintMiB: sum('footprintMiB'), cpuPct: sum('cpuPct'), wakeupsPerSec: sum('wakeupsPerSec') };
  row.shells = p.children.map((r) => r.command.split(' ')[0]).reduce((a, c) => ((a[c] = (a[c] || 0) + 1), a), {});
  return row;
}

async function terminalsSuite() {
  const out = [];
  for (const [n, lines] of [[0, 0], [1, 5000], [5, 5000], [20, 5000], [20, 20], [1, 200000]]) {
    const s = new Stack('terms');
    try {
      await s.start();
      let c = await s.connect();
      const terms = [];
      const t0 = performance.now();
      for (let i = 0; i < n; i++) {
        const t = await openShell(c);
        const tp = tap(c, t);
        type(c, t, CMD_LINES(lines, 'SCR'));
        await tp.waitFor(/SCR-7\r?\n/, 120000);
        tp.off();
        terms.push(t);
      }
      const fillMs = performance.now() - t0;
      await sleep(SETTLE * 1000);
      const attached = await sampleStack(s, 'attached (one connection watches all ' + n + ')');
      for (const t of terms) release(c, t);
      c.close();
      await sleep(SETTLE * 1000);
      const detached = await sampleStack(s, 'detached (no connection, shells keep running)');
      out.push({ terminals: n, linesPerTerminal: lines, bytesPerTerminalApprox: lines * 77, fillSeconds: fillMs / 1000, attached, detached });
    } finally { await s.stop(); }
  }
  return out;
}

// One keystroke's echo: the time from sending it to a terminal.data frame that carries it.
async function echoSamples(conn, t, ch, count, { settleMs = 25, reset, timeoutMs = 3000 } = {}) {
  const tp = tap(conn, t);
  const times = [];
  await sleep(300);
  for (let i = 0; i < count; i++) {
    tp.reset();
    const sent = performance.now();
    const wait = tp.waitFor(new RegExp(ch), timeoutMs);
    type(conn, t, ch);
    const got = await wait.catch(() => null);
    if (got) times.push(got.at - sent);
    await sleep(settleMs + Math.random() * 40);
    if (reset) { type(conn, t, reset); await sleep(settleMs); }
  }
  tp.off();
  return { lost: count - times.length, timeoutMs, ms: stats(times) };
}

// A program that answers each key at once while it streams output (what an agent or a TUI does): the tty's own
// echo cannot stand in for it, because the kernel drops echo while its output queue is full.
const FLOOD_ECHO_PY = [
  'import os, select, sys, tty',
  'tty.setraw(0)',
  "chunk = (b'perch flood line 0123456789 the quick brown fox jumps over the lazy dog\\r\\n' * 64)",
  'left = 40000',
  'while left:',
  '    left -= 1',
  '    r, _, _ = select.select([0], [], [], 0)',
  '    if r:',
  '        k = os.read(0, 64)',
  '        if k == b"\\x03": break',
  '        os.write(1, k)',
  '    else:',
  '        os.write(1, chunk)',
  '',
].join('\n');

async function echoSuite() {
  const N = num('ECHO_SAMPLES', 300);
  const s = new Stack('echo');
  const res = {};
  try {
    await s.start();
    const c = await s.connect();
    const a = await openShell(c); await shellReady(c, a);
    log('echo: zsh idle');
    // zsh's line editor, one letter then ctrl-U (kill line), connection otherwise idle.
    res.zshIdle = await echoSamples(c, a, 'x', N, { reset: '\x15' });
    // The tty's own echo (cat, canonical mode): the floor of core + daemon + PTY.
    const b = await openShell(c); await shellReady(c, b);
    { const tp = tap(c, b); type(c, b, 'cat > /dev/null\n'); await sleep(500); tp.off(); }
    log('echo: tty echo');
    res.ttyEchoIdle = await echoSamples(c, b, 'x', N);
    type(c, b, '\x03'); await sleep(300);
    // Another terminal floods ASCII output that this connection reads.
    const f = await openShell(c); await shellReady(c, f);
    const floodTap = tap(c, f);
    type(c, f, "yes 'perch flood line 0123456789 the quick brown fox jumps over the lazy dog'\n");
    await sleep(1500);
    const bytes0 = floodTap.bytes, w0 = performance.now();
    log('echo: other terminal flooding, watched');
    res.zshOtherTerminalFloodWatched = await echoSamples(c, a, 'x', N, { reset: '\x15' });
    res.floodMiBPerSecondWatched = (floodTap.bytes - bytes0) / 2 ** 20 / ((performance.now() - w0) / 1000);
    type(c, f, '\x03'); await sleep(800); floodTap.off();
    // The same flood with no viewer on it.
    type(c, f, "yes 'perch flood line 0123456789 the quick brown fox jumps over the lazy dog'\n");
    await sleep(500); release(c, f); await sleep(1000);
    log('echo: other terminal flooding, no viewer');
    res.zshOtherTerminalFloodUnwatched = await echoSamples(c, a, 'x', N, { reset: '\x15' });
    // Stop that flood without attaching to it: re-attaching a flooding terminal that nobody watches does not answer (see the evidence file).
    for (const r of s.processes().children) if (/^yes /.test(r.command)) process.kill(r.pid, 'SIGTERM');
    await sleep(800);
    // The terminal being typed into is the one that streams: a program that answers keys while it prints.
    fs.writeFileSync(path.join(s.dir, 'flood-echo.py'), FLOOD_ECHO_PY);
    const g = await openShell(c); await shellReady(c, g);
    const gTap = tap(c, g); type(c, g, '/usr/bin/python3 ' + path.join(s.dir, 'flood-echo.py') + '\n'); await sleep(500);
    log('echo: same terminal flooding');
    res.sameTerminalFloodAnsweringProgram = await echoSamples(c, g, 'Q', Math.min(N, 40), { settleMs: 5, timeoutMs: 2000 });
    res.sameTerminalFloodBytesDuring = gTap.bytes;
    res.sameTerminalFloodMiBPerSecond = gTap.bytes / 2 ** 20 / ((performance.now() - (gTap.firstAt || performance.now())) / 1000);
    type(c, g, '\x03');
    c.close();
  } finally { await s.stop(); }
  return { samplesPerScenario: N, scenarios: res,
    note: 'ms from ws.send of one key to the terminal.data frame that contains it, inside one node process (no browser, no parser, no paint); key spacing 25-65 ms. Lost = no frame with the key within the timeout.' };
}

export function makeFlood(dir, kind, bytes, name = kind) {
  const file = path.join(dir, name + '.bin');
  const chunks = []; let size = 0, line = 0;
  let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const body = 'the quick brown fox jumps over the lazy dog 0123456789 abcdefghijklmnopqrstuvwxyz';
  while (size < bytes) {
    line++;
    let s;
    if (kind === 'ascii') s = 'L' + String(line).padStart(8, '0') + ' ' + body.slice(0, 62) + '\n';
    else {
      s = 'L' + String(line).padStart(8, '0') + ' ';
      for (let i = 0; i < 12; i++) {
        const pick = rnd();
        if (pick < 0.4) s += '\x1b[38;5;' + Math.floor(rnd() * 256) + 'm';
        else if (pick < 0.7) s += '\x1b[38;2;' + Math.floor(rnd() * 256) + ';' + Math.floor(rnd() * 256) + ';' + Math.floor(rnd() * 256) + ';48;5;' + Math.floor(rnd() * 256) + 'm';
        else if (pick < 0.85) s += '\x1b[1m\x1b[4m';
        else s += '\x1b[0m';
        s += body.slice(i * 4, i * 4 + 5);
      }
      s += '\x1b[0m\n';
    }
    chunks.push(s); size += s.length;
    if (chunks.length > 4096) { fs.appendFileSync(file, chunks.join('')); chunks.length = 0; }
  }
  fs.appendFileSync(file, chunks.join(''));
  return { file, bytes: fs.statSync(file).size, lines: line };
}

function perlTime() { return "perl -MTime::HiRes=time -e 'printf \"%.3f\\n\",time'"; }


// Writes a file's bytes to stdout at a steady rate for a time, then reports how many it wrote.
const PACED_PY = [
  'import sys, time',
  'path, rate, secs = sys.argv[1], float(sys.argv[2]) * 1048576, float(sys.argv[3])',
  'data = open(path, "rb").read()',
  'out = sys.stdout.buffer',
  'chunk, i, sent, t0 = 8192, 0, 0, time.time()',
  'while time.time() - t0 < secs:',
  '    out.write(data[i:i + chunk]); out.flush()',
  '    sent += chunk; i = (i + chunk) % (len(data) - chunk)',
  '    ahead = sent / rate - (time.time() - t0)',
  '    if ahead > 0: time.sleep(ahead)',
  'out.write(("\\nSENT %d\\n" % sent).encode()); out.flush()',
  '',
].join('\n');

// A steady stream a viewer must keep up with: the highest rate it sustains without the core ending its connection.
async function pacedRuns(s, flood, kinds) {
  const script = path.join(s.dir, 'paced.py'); fs.writeFileSync(script, PACED_PY);
  const out = {};
  for (const [kind, rates] of kinds) {
    out[kind] = [];
    for (const rate of rates) {
      const cc = await s.connect();
      const t = await openShell(cc); await shellReady(cc, t);
      const tp = tap(cc, t);
      const secs = 4, t0 = performance.now(), bytes0 = tp.bytes;
      type(cc, t, '/usr/bin/python3 ' + script + ' ' + flood[kind].file + ' ' + rate + ' ' + secs + '; echo PACED-END-$((6*7))\n');
      const end = await tp.waitFor(/PACED-END-42/, 30000).then((r) => ({ at: r.at, text: r.text }), (e) => ({ error: String(e.message).slice(0, 100), at: performance.now() }));
      const sent = Number((end.text || tp.text).match(/SENT (\d+)/)?.[1] ?? NaN);
      out[kind].push({ offeredMiBPerSecond: rate, seconds: secs, completed: !end.error, ended: end.error || null, bytesSent: sent, bytesReceived: tp.bytes - bytes0, endLagMs: end.error ? null : end.at - t0 - secs * 1000 });
      tp.off(); cc.close();
      for (const r of s.processes().children) if (/python3/.test(r.command)) { try { process.kill(r.pid, 'SIGKILL'); } catch {} }
      await sleep(500);
    }
  }
  return out;
}

async function throughputSuite() {
  const MIB = num('FLOOD_MIB', 64);
  const out = {};
  const s = new Stack('tput');
  try {
    await s.start();
    // Capture with no viewer takes the full workloads; the viewer runs take a quarter of them (a reader that stalls for a few
    // tens of ms at these rates is disconnected by the core, so a shorter stream gives it fewer chances to be).
    const flood = { ascii: makeFlood(s.dir, 'ascii', MIB * 2 ** 20), ansi: makeFlood(s.dir, 'ansi', Math.max(4, MIB / 4) * 2 ** 20) };
    const viewerFlood = { ascii: makeFlood(s.dir, 'ascii', Math.max(2, MIB / 4) * 2 ** 20, 'ascii-viewer'), ansi: makeFlood(s.dir, 'ansi', Math.max(2, MIB / 8) * 2 ** 20, 'ansi-viewer') };
    const c = await s.connect();
    for (const kind of ['ascii', 'ansi']) {
      const f = flood[kind];
      const run = {};
      // Baseline: the same bytes with no terminal in the way.
      const base = await new Promise((res) => { const t0 = performance.now(); const p = spawn('/bin/cat', [f.file], { stdio: ['ignore', 'ignore', 'ignore'] }); p.on('exit', () => res((performance.now() - t0) / 1000)); });
      run.catToDevNullSeconds = base;
      // (a) a viewer reads every frame, three times (the core ends the connection of a reader that falls behind, so a run can end early).
      // tty output translation is off so the byte count is exact. RSS is sampled by a separate process: a sampler in this one would be a slow reader.
      run.viewerAttached = [];
      for (let attempt = 0; attempt < 3; attempt++) {
        log('throughput', kind, 'viewer run', attempt + 1);
        const cc = await s.connect();
        const t = await openShell(cc); await shellReady(cc, t);
        let tp = tap(cc, t); type(cc, t, 'stty -onlcr; ' + probeCmd('stty', 6, 7)); await tp.waitFor(probeRe('stty', 6, 7)); tp.off();
        tp = tap(cc, t);
        const rssFile = path.join(s.dir, 'rss-' + kind + attempt + '.txt');
        const pids = [s.core.pid, s.daemonPid()];
        const sampler = spawn('/bin/sh', ['-c', 'while :; do for p in ' + pids.join(' ') + '; do echo "$p $(ps -o rss= -p $p)"; done >> ' + rssFile + '; sleep 0.25; done'], { stdio: 'ignore' });
        await sleep(600);
        let frames = 0, maxFrame = 0;
        const off = cc.on((m) => { if (m.type === 'terminal.data' && m.terminalId === t.terminalId) { frames++; if (m.data.length > maxFrame) maxFrame = m.data.length; } });
        const bytes0 = tp.bytes, t0 = performance.now();
        const vf = viewerFlood[kind];
        type(cc, t, 'cat ' + vf.file + '; echo ' + kind + '-END-$((6*7))\n');
        const outcome = await tp.waitFor(new RegExp(kind + '-END-42'), 120000).then((r) => ({ at: r.at }), (e) => ({ error: String(e.message).slice(0, 120), at: performance.now() }));
        off(); sampler.kill('SIGTERM'); await sleep(300);
        const got = tp.bytes - bytes0, secs = (outcome.at - t0) / 1000;
        const rss = {}; for (const l of fs.readFileSync(rssFile, 'utf8').split('\n')) { const [p, k] = l.split(' '); if (k) rss[p] = Math.max(rss[p] || 0, Number(k) / 1024); }
        run.viewerAttached.push({ completed: !outcome.error, ended: outcome.error || null, seconds: secs, mibPerSecond: got / 2 ** 20 / secs, fileBytes: vf.bytes, bytesReceived: got, frames, maxFrameChars: maxFrame,
          peakRssMiB: { core: rss[pids[0]], perchd: rss[pids[1]] } });
        tp.off(); cc.close();
        // A reader that was cut off leaves its cat running with nobody watching: end it before the next run.
        for (const r of s.processes().children) if (/^(cat|\/bin\/cat) /.test(r.command)) { try { process.kill(r.pid, 'SIGKILL'); } catch {} }
        await sleep(1000);
      }
      // (b) no viewer: the shell finishes the same cat while nobody is attached.
      log('throughput', kind, 'no viewer');
      // How long the core takes to answer after the viewer runs (one of them may have been cut off with its cat still printing).
      { const t = performance.now(); c.send({ type: 'session.list' }); run.coreAnswersAfterViewerRunsMs = await c.wait((m) => m.type === 'session.list', 60000).then(() => performance.now() - t, () => 'no answer in 60 s'); }
      try {
      const u = await openShell(c); await shellReady(c, u);
      let tp = tap(c, u); type(c, u, 'stty -onlcr; ' + probeCmd('stty', 6, 7)); await tp.waitFor(probeRe('stty', 6, 7)); tp.off();
      const startFile = path.join(s.dir, kind + '-start.txt'), endFile = path.join(s.dir, kind + '-end.txt');
      type(c, u, ' ' + perlTime() + ' > ' + startFile + '; cat ' + f.file + '; ' + perlTime() + ' > ' + endFile + '; echo ' + kind + '-NV-$((6*7))\n');
      await sleep(300); release(c, u);
      const before2 = Date.now();
      while (!fs.existsSync(endFile) && Date.now() - before2 < 300000) await sleep(100);
      const secs2 = Number(fs.readFileSync(endFile, 'utf8')) - Number(fs.readFileSync(startFile, 'utf8'));
      run.noViewer = { seconds: secs2, mibPerSecond: f.bytes / 2 ** 20 / secs2 };
      await sleep(500);
      // reattach: what the daemon kept.
      const t1 = performance.now();
      const again = await attach(c, u.sessionId);
      const replay = again.replay;
      const nums = [...replay.matchAll(/L(\d{8}) /g)].map((m) => Number(m[1]));
      let gaps = 0; for (let i = 1; i < nums.length; i++) if (nums[i] !== nums[i - 1] + 1) gaps++;
      run.reattachAfterNoViewer = { attachMs: performance.now() - t1, replayBytes: replay.length, lineNumbersFirst: nums[0] ?? null, lineNumbersLast: nums[nums.length - 1] ?? null, linesInReplay: nums.length, lineNumberGaps: gaps, totalLinesInFlood: f.lines, endsWithMarker: replay.includes(kind + '-NV-42') };
      release(c, again);
      } catch (e) { run.noViewerError = String(e.message).slice(0, 200); }
      out[kind] = run;
    }
    log('throughput: paced streams');
    try { out.paced = await pacedRuns(s, flood, [['ascii', [5, 20, 40]], ['ansi', [1, 5, 10, 20]]]); } catch (e) { out.pacedError = String(e.message).slice(0, 200); }
    log('throughput: slow consumer');
    try {
    // (c) a slow consumer: this connection's reader stops for 3 s in the middle of an ASCII flood (blocking the event loop).
    {
      const c2 = await s.connect();
      const v = await openShell(c2); await shellReady(c2, v);
      const f = flood.ascii; const cmd = 'stty -onlcr; cat ' + f.file + '; echo SLOW-END-$((6*7))\n';
      const vt = tap(c2, v); let rssPeak = 0;
      const watch = setInterval(async () => { const p = await s.processesAsync(); rssPeak = Math.max(rssPeak, (p.core?.rssKiB || 0) / 1024 + (p.perchd?.rssKiB || 0) / 1024); }, 250);
      const rssBefore = (() => { const p = s.processes(); return (p.core.rssKiB + p.perchd.rssKiB) / 1024; })();
      const t0 = performance.now(); type(c2, v, cmd); await sleep(150);
      const bytesAtStall = vt.bytes; spawnSync('sleep', ['3']);
      const outcome = await vt.waitFor(/SLOW-END-42/, 30000).then(() => 'completed', (e) => String(e.message).slice(0, 160));
      clearInterval(watch);
      const closed = c2.closedInfo || null;
      const after = await s.connect(); const again = await attach(after, v.sessionId);
      const nums = [...again.replay.matchAll(/L(\d{8}) /g)].map((m) => Number(m[1]));
      let gaps = 0; for (let i = 1; i < nums.length; i++) if (nums[i] !== nums[i - 1] + 1) gaps++;
      out.slowConsumer = { stalledSeconds: 3, bytesDeliveredAtStall: bytesAtStall, outcome, connectionClosedByCore: closed, bytesDeliveredInTotal: vt.bytes, fileBytes: f.bytes,
        corePlusPerchdRssMiB: { before: rssBefore, peakDuring: rssPeak },
        freshReplayOnReconnect: { replayBytes: again.replay.length, firstLine: nums[0] ?? null, lastLine: nums[nums.length - 1] ?? null, lineGaps: gaps, totalLinesInFlood: f.lines } };
      after.close(); c2.close();
    }
    } catch (e) { out.slowConsumerError = String(e.message).slice(0, 200); }
    c.close();
  } finally { await s.stop(); }
  return { floodMiB: { ascii: MIB, ansi: Math.max(4, MIB / 4) }, results: out,
    note: 'ASCII: 79-byte lines. ANSI: 12 colour/attribute changes per line (256-colour, truecolor, bold/underline, reset), deterministic. cat of the same file to /dev/null is the floor. Viewer = one node WebSocket reading every frame (no parser, no paint).' };
}

function genRepo(dir, files, bigDir) {
  fs.mkdirSync(dir, { recursive: true });
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_AUTHOR_NAME: 'perf', GIT_AUTHOR_EMAIL: 'perf@example.invalid', GIT_COMMITTER_NAME: 'perf', GIT_COMMITTER_EMAIL: 'perf@example.invalid' };
  const git = (...a) => execFileSync('git', a, { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
  git('init', '-q', '-b', 'main');
  const perDir = 100;
  const line = 'fn handler_%d(input: &str) -> usize { input.len() + %d } // the quick brown fox jumps over the lazy dog\n';
  for (let i = 0; i < files; i++) {
    const d = path.join(dir, 'src', 'mod' + String(Math.floor(i / perDir)).padStart(4, '0'));
    if (i % perDir === 0) fs.mkdirSync(d, { recursive: true });
    let body = '';
    for (let k = 0; k < 20; k++) body += line.replace('%d', i + '_' + k).replace('%d', k);
    fs.writeFileSync(path.join(d, 'file' + String(i).padStart(5, '0') + '.rs'), body);
  }
  fs.mkdirSync(path.join(dir, 'flat'), { recursive: true });
  for (let i = 0; i < 2000; i++) fs.writeFileSync(path.join(dir, 'flat', 'item' + String(i).padStart(4, '0') + '.txt'), 'x ' + i + '\n');
  let big = ''; for (let i = 0; big.length < 100 * 1024; i++) big += 'line ' + String(i).padStart(6, '0') + ' the quick brown fox jumps over the lazy dog 0123456789\n';
  fs.writeFileSync(path.join(dir, 'big-100k.txt'), big);
  fs.writeFileSync(path.join(dir, '.gitignore'), 'target/\n');
  git('add', '-A'); git('commit', '-q', '-m', 'generated');
  return { tracked: execFileSync('git', ['ls-files'], { cwd: dir, env }).toString().split('\n').filter(Boolean).length };
}

async function timed(n, fn) { const v = []; for (let i = 0; i < n; i++) { const t = performance.now(); await fn(i); v.push(performance.now() - t); } return v; }

async function measureRepo(label, dir, { bigFile, subDir, queries, dirty }) {
  const s = new Stack('files');
  const r = { label, path: dir };
  try {
    await s.start();
    const c = await s.connect();
    const t0 = performance.now();
    const created = await c.call('project.create', { path: dir });
    r.projectCreateMsCold = performance.now() - t0;
    const wid = created.workspaces[0].id;
    r.workspaceSnapshotMs = stats(await timed(20, () => c.call('workspace.snapshot', {})));
    // the first call of each kind after the core started (cold in the core; the OS cache is warm), then the next 30.
    const run = async (name, fn) => { const v = await timed(31, fn); r[name] = { cold: Math.round(v[0] * 100) / 100, warm: stats(v.slice(1)) }; };
    await run('treeRootMs', () => c.call('fs.tree', { workspaceId: wid, path: '' }));
    await run('treeSubdirMs', () => c.call('fs.tree', { workspaceId: wid, path: subDir }));
    if (fs.existsSync(path.join(dir, 'flat'))) { // the generated tree's one directory of 2,000 files
      const flat = await c.call('fs.tree', { workspaceId: wid, path: 'flat' });
      r.flatDirectory = { entriesInPage: flat.entries.length, truncated: flat.truncated };
    }
    await run('openBigTextFileMs', () => c.call('fs.read', { workspaceId: wid, path: bigFile }));
    r.fileOpened = bigFile;
    for (const q of queries) await run('searchMs[' + q + ']', () => c.call('fs.search', { workspaceId: wid, query: q, recent: [] }));
    r.searchHits = {}; for (const q of queries) { const x = await c.call('fs.search', { workspaceId: wid, query: q, recent: [] }); r.searchHits[q] = { entries: x.entries.length, truncated: x.truncated }; }
    await run('gitStatusMs', () => c.call('git.status', { workspaceId: wid }));
    const st = await c.call('git.status', { workspaceId: wid }); r.gitStatusEntries = st.status.entries.length;
    if (dirty) { dirty(); const v = await timed(11, () => c.call('git.status', { workspaceId: wid })); r.gitStatusDirtyMs = { entries: (await c.call('git.status', { workspaceId: wid })).status.entries.length, cold: Math.round(v[0] * 100) / 100, warm: stats(v.slice(1)) }; }
    c.close();
  } finally { await s.stop(); }
  return r;
}

// Attaching to a terminal whose output is still streaming with nobody watching: the open is answered, and the lease request after it
// is not (the core and the daemon sit idle). Kept as its own suite so the failure is one command to reproduce.
async function attachSuite() {
  const s = new Stack('attach');
  const out = [];
  try {
    await s.start(); const c = await s.connect();
    const f = makeFlood(s.dir, 'ascii', num('FLOOD_MIB', 64) * 2 ** 20);
    for (const waitMs of [2500, 300, 150]) {
      const t = await openShell(c); await shellReady(c, t);
      type(c, t, 'stty -onlcr; cat ' + f.file + '; echo ATT-END-$((6*7))\n'); await sleep(100); release(c, t);
      await sleep(waitMs);
      const c2 = await s.connect(); const viewId = 'v1'; const t0 = performance.now(); const row = { waitAfterReleaseMs: waitMs };
      const opened = await c2.call('agent.terminal.open', { sessionId: t.sessionId, providerId: 'terminal', viewId, cols: 100, rows: 30 }, { requestId: viewId }).then((x) => x, (e) => ({ err: String(e.message) }));
      row.openMs = opened.err ? opened.err : performance.now() - t0; row.replayBytes = opened.replay?.length;
      if (!opened.err) {
        const t1 = performance.now();
        const r = await c2.call('agent.control.acquire', { sessionId: t.sessionId, workspaceId: opened.status.key.workspaceId, agentId: 'terminal', channel: 'input', ifUnowned: true }, { ms: 20000 }).then(() => null, (e) => String(e.message));
        row.acquire = r ? 'no answer in 20 s: ' + r : { ms: performance.now() - t1 };
      }
      out.push(row); c2.close();
      await sleep(1500);
    }
    c.close();
  } finally { await s.stop(); }
  return out;
}

async function filesSuite() {
  const repo = process.env.REPO || ROOT;
  const files = num('GEN_FILES', 10000);
  const tracked = execFileSync('git', ['-C', repo, 'ls-files'], { maxBuffer: 1 << 28 }).toString().split('\n').filter(Boolean).length;
  const results = [];
  results.push({ repoTracked: tracked, ...(await measureRepo('this repository', repo, { bigFile: 'docs/TESTING.md', subDir: 'crates/perch-native/src', queries: ['TESTING', 'termview', 'vt.rs', 'zzzz'] })) });
  const scratch = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'perch-perf-gen-'));
  try {
    const t = performance.now();
    const gen = genRepo(scratch, files);
    log('generated', gen.tracked, 'tracked files in', Math.round(performance.now() - t), 'ms');
    const dirty = () => { for (let i = 0; i < 100; i++) fs.appendFileSync(path.join(scratch, 'src/mod0000/file' + String(i).padStart(5, '0') + '.rs'), '// edit\n'); for (let i = 0; i < 50; i++) fs.writeFileSync(path.join(scratch, 'new' + i + '.txt'), 'new\n'); };
    results.push({ repoTracked: gen.tracked, ...(await measureRepo('generated ' + gen.tracked + '-file tree', scratch, { bigFile: 'big-100k.txt', subDir: 'src/mod0050', queries: ['file09999', 'file0099', 'mod0050', 'zzzz'], dirty })) });
  } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
  return results;
}

const suites = { startup: startupSuite, terminals: terminalsSuite, echo: echoSuite, throughput: throughputSuite, files: filesSuite, attach: attachSuite };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const name = process.argv[2];
  const outIdx = process.argv.indexOf('--out');
  const outFile = outIdx > 0 ? process.argv[outIdx + 1] : null;
  const names = name === 'all' ? Object.keys(suites) : [name];
  if (!names.every((n) => suites[n])) { console.error('usage: node scripts/measure-perf.mjs <startup|terminals|echo|throughput|files|attach|all> [--out file.json]'); process.exit(2); }
  const result = { environment: environment() };
  for (const n of names) {
    log('suite', n, 'load', environment().load);
    // A suite that wedges is stopped (its stacks are cleaned up by the signal handler) rather than left running.
    const watchdog = setTimeout(() => { log('suite', n, 'ran past SUITE_SECONDS; stopping'); process.kill(process.pid, 'SIGTERM'); }, num('SUITE_SECONDS', 1800) * 1000);
    result[n] = await suites[n]();
    clearTimeout(watchdog);
    result[n + 'LoadAfter'] = environment().load;
  }
  const text = JSON.stringify(result, null, 2);
  if (outFile) fs.writeFileSync(outFile, text + '\n'); else console.log(text);
  process.exit(0);
}
