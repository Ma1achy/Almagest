// node tools/cli/twin/opening.mjs [seconds]: opens the page in node and tells which of its tasks hold the thread, which frames send much to the chip and which answers copy much
import { Session } from 'node:inspector/promises';
import { serialize } from 'node:v8';
import { pathToFileURL } from 'node:url';
import { parse } from '../../../src/ui/verbs.mjs';
import { settings } from '../session/driver.mjs';
import { keepingDevice } from './device.mjs';
import { bareTwin } from './page.mjs';

export const OPENING = { mostTaskMs: 16, mostSentBytes: 3.5 * 2 ** 20, mostCopiedBytes: 2 ** 20 };
const { mostTaskMs: MOST_TASK_MS, mostSentBytes: MOST_SENT_BYTES, mostCopiedBytes: MOST_COPIED_BYTES } = OPENING;
const GALAXY_BYTES = 20e6, LONGEST_MS = 300_000;
// source: measured on a calm M3 with node 22, the sum below
const CALM_SUM_MS = 4.3;

const COMMON = new Set(['frame', 'tick', 'tick2', 'tick3', 'task', 'turn', 'run', 'attempt', 'runMicrotasks', 'runNextTicks', 'processImmediate', 'processTimers', 'listOnTimeout', 'showFrame', 'draw', 'render', 'prepare', '(garbage collector)']);
const cpuMs = () => { const { user, system } = process.cpuUsage(); return (user + system) / 1000; };
function sumMs() {
  let sum = 0;
  const from = performance.now();
  for (let i = 1; i < 5e6; i++) sum += Math.sqrt(i) / i;
  return sum > 0 ? performance.now() - from : 0;
}
const bytesOf = value => { try { return serialize(value).length; } catch { return 0; } };

function namesIn(profile, fromMs, toMs) {
  const nodes = new Map(profile.nodes.map(node => [node.id, node])), above = new Map(profile.nodes.flatMap(({ id, children = [] }) => children.map(child => [child, id]))), time = new Map();
  let at = profile.startTime;
  profile.samples.forEach((id, i) => {
    at += profile.timeDeltas[i];
    if (at < 1000 * fromMs || at > 1000 * toMs) return;
    const seen = new Set();
    for (let node = id; node; node = above.get(node)) seen.add(nodes.get(node).callFrame.functionName);
    for (const name of seen) time.set(name, (time.get(name) ?? 0) + profile.timeDeltas[i] / 1000);
  });
  return [...time].filter(([name]) => name && !/^\((root|program)\)$/.test(name)).sort((a, b) => b[1] - a[1]).filter(([name, ms]) => ms > .3 * (toMs - fromMs) && !COMMON.has(name)).map(([name]) => name);
}

export async function watchOpening(seconds) {
  const graphics = keepingDevice(), session = new Session(), faults = [], long = [], heavy = [], copied = [], { queue } = graphics.device, write = queue.writeBuffer.bind(queue), clone = globalThis.structuredClone;
  let turns = 0, sent = 0, volumes = 0, by = new Map(), slow = 1;
  const sums = [];
  session.connect();
  await session.post('Profiler.enable');
  await session.post('Profiler.setSamplingInterval', { interval: 1000 });
  const begun = Number(process.hrtime.bigint()) / 1e6;
  await session.post('Profiler.start');
  queue.writeBuffer = (buffer, at, data, from, size) => {
    const bytes = size === undefined ? data.byteLength : size * (data.BYTES_PER_ELEMENT ?? 1);
    sent += bytes;
    if (buffer.label === 'Volumes') volumes += bytes;
    by.set(buffer.label, (by.get(buffer.label) ?? 0) + bytes);
    return write(buffer, at, data, from, size);
  };
  globalThis.structuredClone = (value, options) => {
    if (value?.reading || value?.structurePiece) {
      const moved = (options?.transfer ?? []).reduce((sum, { byteLength }) => sum + byteLength, 0), bytes = bytesOf(value) - moved;
      if (bytes > MOST_COPIED_BYTES && !ArrayBuffer.isView(value.structurePiece?.value)) copied.push(`${(bytes / 1e6).toFixed(1)} MB: ` + Object.entries(value).map(([name, part]) => [part?.path ? `${name} ${part.path.join('.')} (${Object.prototype.toString.call(part.value).slice(8, -1)} ${part.value?.length ?? Object.keys(part.value ?? {}).join('/')})` : name, bytesOf(part)]).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, size]) => `${name} ${(size / 1e6).toFixed(1)}`).join(', '));
    }
    return clone(value, options);
  };
  const task = (name, run) => {
    const wall = process.hrtime.bigint(), cpu = cpuMs();
    sent = 0;
    by = new Map();
    const answer = run(), ended = process.hrtime.bigint(), ms = Math.min(Number(ended - wall) / 1e6, cpuMs() - cpu);
    if (ms > MOST_TASK_MS) long.push({ name, ms, from: Number(wall) / 1e6, to: Number(ended) / 1e6 });
    if (sent > MOST_SENT_BYTES) heavy.push(`${name} ${(sent / 2 ** 20).toFixed(1)} MB: ` + [...by].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([label, bytes]) => `${label} ${(bytes / 2 ** 20).toFixed(1)}`).join(', '));
    return answer;
  };
  try {
    const twin = await bareTwin({ size: '960x600', seed: '1' }, settings.define, graphics, false, task);
    try {
      const last = performance.now() + LONGEST_MS;
      let until = last;
      for (let turn = 0; performance.now() < until; turn++) {
        if (until === last && volumes > GALAXY_BYTES) until = Math.min(last, performance.now() + 1000 * seconds);
        await twin.turn();
        turns++;
        if (turn % 50 === 0) sums.push(sumMs());
      }
      faults.push(...twin.faults, ...(await twin.run(parse(['light-picture', 'status']))).fault ?? []);
    } finally { await twin.close(); }
  } finally { globalThis.structuredClone = clone; }
  const { profile } = await session.post('Profiler.stop');
  session.disconnect();
  const later = profile.startTime / 1000 - begun;
  slow = Math.max(1, sums.sort((a, b) => a - b)[sums.length >> 1] / CALM_SUM_MS);
  const over = long.filter(({ ms }) => ms > MOST_TASK_MS * slow).sort((a, b) => b.ms - a.ms).map(({ name, ms, from, to }) => ({ task: name, ms: Math.round(ms), names: namesIn(profile, from + later, to + later) }));
  return { slow, turns, volumes, faults, over, heavy, copied };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(await watchOpening(Number(process.argv[2] ?? 30)), null, 1));
  process.exit(0);
}
