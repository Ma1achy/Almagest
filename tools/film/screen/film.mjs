/**
 * Films the page while a journey is made through it, and checks the film.
 *   node tools/film/screen/film.mjs JOURNEY.json OUT [--on screen|chip|soft] [--size 1512x945] [--at GALAXY] [--without-recorder] [--owner-agreed]
 * The journey is a list of MCP verbs, each with its words. Nothing but the MCP speaks to the page: real mouse and keys, no scripted eye.
 * On `screen` the recorder (recorder.swift) takes the window off the Mac's screen from outside; the page's own log of the pictures it showed comes
 * through the MCP, and check.py compares both. `--without-recorder` makes the same journey alone, for what the recorder costs.
 * It opens a window on somebody's Mac, so it wants `--owner-agreed`: their yes to this recording, not the system's leave.
 * On `chip` the journey is only made, for the guard's probes (GPU_PROBE). On `soft` the film is drawn from the log, to try all of it without a screen:
 * such a film shows the clock's line and nothing else, and proves nothing about the engine.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';

const here = import.meta.dirname, words = process.argv.slice(2);
const option = (name, otherwise) => { const i = words.indexOf('--' + name); return i < 0 ? otherwise : words.splice(i, 2)[1]; };
const flag = name => words.includes('--' + name) && !!words.splice(words.indexOf('--' + name), 1);
const alone = flag('without-recorder'), agreed = flag('owner-agreed');
const on = option('on', 'screen'), size = option('size', '1512x945'), at = option('at', ''), [file, folder] = words;
if (!file || !folder || !['screen', 'chip', 'soft'].includes(on)) throw Error('Use film.mjs JOURNEY.json OUT [--on screen|chip|soft] [--size 1512x945] [--without-recorder]');
/** A journey is written for a page of this size; places in it are scaled to the size asked for, so that a probe at a quarter makes the same journey. */
const WRITTEN_FOR = [1512, 945], [width, height] = size.split('x').map(Number);
const scaled = word => /^\d+,\d+$/.test(word) ? word.split(',').map((v, i) => Math.round(v * [width, height][i] / WRITTEN_FOR[i])).join(',') : word;
const steps = JSON.parse(readFileSync(file, 'utf8')).map(step => step.map(scaled)), out = resolve(folder), film = join(out, 'film');
mkdirSync(out, { recursive: true });
if (existsSync(film + '.mov')) throw Error('There is a film in ' + out + ' already');
const save = (name, value) => writeFileSync(join(out, name), JSON.stringify(value));

function recorder() {
  const source = join(here, 'recorder.swift'), folder = join(tmpdir(), 'almagest-recorder'), made = join(folder, 'recorder');
  if (existsSync(made) && statSync(made).mtimeMs > statSync(source).mtimeMs) return made;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'main.swift'), readFileSync(source));
  execFileSync('xcrun', ['swiftc', '-O', '-swift-version', '5', '-suppress-warnings', join(folder, 'main.swift'), '-o', made], { stdio: 'inherit' });
  return made;
}

/** The server as any agent starts it. */
async function visit() {
  const child = spawn(process.execPath, ['tools/almagest.mjs', 'mcp'], { stdio: ['pipe', 'pipe', 'inherit'] }), waiting = new Map();
  let id = 0, gone = false;
  createInterface({ input: child.stdout }).on('line', line => { const m = JSON.parse(line); waiting.get(m.id)?.yes(m); waiting.delete(m.id); });
  const ended = new Promise(done => child.once('close', () => { gone = true; for (const w of waiting.values()) w.no(Error('The MCP server ended')); done(); }));
  const rpc = (method, params) => gone ? Promise.reject(Error('The MCP server ended')) : new Promise((yes, no) => {
    waiting.set(++id, { yes, no });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  const tool = async (name, args = {}) => {
    const { result, error } = await rpc('tools/call', { name, arguments: args }), answer = result?.structuredContent;
    if (!answer?.ok) throw Error(name + ' ' + JSON.stringify(args) + ': ' + (answer?.error ?? error?.message));
    const kept = answer.data?.artifact;
    if (kept?.format !== 'json') return answer.data;
    const parts = [];
    for (let offset = 0; offset !== null;) {
      const part = await tool('read', { file: kept.file, offset });
      parts.push(Buffer.from(part.base64, 'base64'));
      offset = part.next;
    }
    unlinkSync(kept.file);
    return JSON.parse(Buffer.concat(parts));
  };
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'film', version: '1' } });
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  /** The server is ended by its own id, however the run went: one that has lost its caller would spin on. */
  const stopNow = signal => { if (!gone) try { child.kill(signal); } catch { /* it has gone meanwhile */ } };
  process.once('exit', () => stopNow('SIGKILL'));
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, () => { stopNow('SIGTERM'); setTimeout(() => process.exit(1), 3000); });
  const within = ms => Promise.race([ended, new Promise(done => setTimeout(done, ms).unref())]);
  return { tool, async end() {
    child.stdin.end();
    await within(3000);
    stopNow('SIGTERM');
    await within(5000);
    stopNow('SIGKILL');
  } };
}

/** The recorder at work: ready once its first word has come, ended by a file beside the film. */
async function record(pid, most) {
  const child = spawn(recorder(), ['record', String(pid), film, String(most)], { stdio: ['ignore', 'pipe', 'inherit'] }), told = [];
  const ended = new Promise(done => child.once('close', done));
  await new Promise((yes, no) => {
    createInterface({ input: child.stdout }).on('line', line => {
      const word = JSON.parse(line);
      told.push(word);
      if (word.recording) yes();
      if (word.failed) no(Error('The recorder: ' + word.failed));
    });
    void ended.then(() => no(Error('The recorder ended before it began')));
  });
  return async () => { writeFileSync(film + '.stop', ''); await ended; return told; };
}

/** What the page says it showed; the film is asked the same by check.py. */
function rates(rows) {
  const shown = rows.filter((r, i) => i && r.picture !== rows[i - 1].picture), first = rows[0], last = rows.at(-1), gaps = shown.slice(1).map((r, i) => r.clock - shown[i].clock);
  return { seconds: (last.clock - first.clock) / 1000, turnsASecond: 1000 * (last.tick - first.tick) / (last.clock - first.clock),
    picturesASecond: 1000 * (last.picture - first.picture) / (last.clock - first.clock), longestGapMs: Math.max(0, ...gaps) };
}

if (on === 'screen') {
  if (!agreed) throw Error('A window opens on the screen and is recorded. Ask the owner of the Mac first, then add --owner-agreed');
  const state = JSON.parse(execFileSync(recorder(), ['state'], { encoding: 'utf8' }));
  save('screen.json', state);
  if (state.asleep || state.locked || !state.leave && !alone) throw Error('The screen is ' + (state.asleep ? 'asleep' : state.locked ? 'locked' : 'not ours to record') + '. Nothing was woken or asked for');
}
const { tool, end } = await visit(), made = [];
let stop, told;
try {
  const opened = await tool('open', { on, page: 'bare?stamp=1' + (at && '&at=' + at), size }), began = performance.now();
  if (on === 'screen' && !alone) stop = await record(opened.pid, 1800);
  for (const [verb, ...args] of steps) {
    const at = performance.now() - began;
    console.error((at / 1000).toFixed(1) + ' s', verb, ...args);
    made.push({ atMs: Math.round(at), verb, args, answer: await tool('do', { verb, args }), tookMs: Math.round(performance.now() - began - at) });
  }
  told = await stop?.();
  stop = undefined;
  const { build, layout, columns, rows } = await tool('do', { verb: 'stamp', args: ['--bare'] }), log = rows.map(r => Object.fromEntries(columns.map((c, i) => [c, r[i]])));
  save('log.json', { on, size, build, layout, rows: log });
  save('rates.json', rates(log));
  console.log(JSON.stringify({ on, recorder: told ?? null, page: rates(log) }));
} finally {
  await stop?.();
  save('journey.json', made);
  // A page that never opened has nothing to close, and its own error is the one to tell.
  await tool('close').catch(error => { console.error(error.message); });
  await end();
}
const python = (script, ...args) => { try { execFileSync('python3', ['-I', join(here, script), ...args], { stdio: 'inherit', env: { ...process.env, RECORDER: recorder() } }); } catch (e) { process.exitCode = e.status ?? 1; } };
if (on === 'soft') python('from-log.py', join(out, 'log.json'), film);
if (existsSync(film + '.mov')) python('check.py', film + '.mov', join(out, 'log.json'), '--json', join(out, 'check.json'));
