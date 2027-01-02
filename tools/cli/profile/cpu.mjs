// profile on the bare engine. In the twin, Node's own inspector speaks the same Profiler and HeapProfiler domains as Chrome
// (https://nodejs.org/api/inspector.html); in a browser, a trace takes the samples of the page and of every worker.
import { readFileSync, writeFileSync } from 'node:fs';
import { SourceMap } from 'node:module';
import { relative } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { parse, usage } from '../../../src/ui/verbs.mjs';
import { byFunction, byPlace, differences, threadsOfTrace } from './by-function.mjs';
import { encode, save } from '../artifacts.mjs';
import { plugFiles } from '../../../src/session/plug/read.mjs';
import { maps, URL_KEPT } from '../twin/bundle.mjs';
import { linePicture } from './line-picture.mjs';
import { HOT_FRAMES, hotFiles } from './hot-files.mjs';

// source: OURS: fine enough for a function of a millisecond, coarse enough that sampling does not dominate
const SAMPLE_US = 200, HEAP_BYTES = 32768;

export async function twinSampler() {
  const { Session } = await import('node:inspector/promises');
  const session = new Session();
  session.connect();
  await session.post('Profiler.enable');
  await session.post('Profiler.setSamplingInterval', { interval: SAMPLE_US });
  await session.post('HeapProfiler.enable');
  // source: CDP HeapProfiler.startSampling; without the two include flags only what still lives is counted
  await session.post('HeapProfiler.startSampling', { samplingInterval: HEAP_BYTES, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  await session.post('Profiler.start');
  return { async stop() {
    const { profile } = await session.post('Profiler.stop');
    const heap = (await session.post('HeapProfiler.stopSampling')).profile.head;
    session.disconnect();
    const locate = twinLocate();
    return { parts: [{ thread: null, profile }], heap, locate, raw: named(profile), rawName: '.cpuprofile',
      note: 'The twin runs page and workers on one thread of Node and loads each as one text: times are of this program, not of a browser' };
  } };
}

/** A viewer is given the bundles by name: their address is all of their code. */
function named(profile) {
  return { ...profile, nodes: profile.nodes.map(n => {
    const known = maps.get(n.callFrame.url.slice(0, URL_KEPT));
    return known ? { ...n, callFrame: { ...n.callFrame, url: 'almagest-twin:' + known.name } } : n;
  }) };
}

function twinLocate() {
  const read = new Map();
  return ({ url, lineNumber, columnNumber }) => {
    const known = maps.get(url.slice(0, URL_KEPT));
    if (!known) return { file: url.startsWith('file:') ? relative(process.cwd(), new URL(url).pathname) : url, line: lineNumber + 1 };
    let source = read.get(url);
    if (!source) read.set(url, source = new SourceMap(known.map));
    // The first line of a named bundle holds its name and is not in its map.
    const at = source.findEntry(lineNumber - 1, columnNumber);
    return { file: at.originalSource?.replace(/^(\.\.\/)+/, '') ?? url, line: (at.originalLine ?? lineNumber) + 1, thread: known.name };
  };
}

async function browserSampler(page) {
  const client = await page.context().newCDPSession(page), events = [];
  client.on('Tracing.dataCollected', ({ value }) => { events.push(...value); });
  const complete = new Promise(done => { client.once('Tracing.tracingComplete', done); });
  await client.send('HeapProfiler.enable');
  await client.send('HeapProfiler.startSampling', { samplingInterval: HEAP_BYTES, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  // source: CDP Tracing.start; the category disabled-by-default-v8.cpu_profiler is what Chrome's own performance panel records
  await client.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline', 'v8.execute',
    'disabled-by-default-devtools.timeline', 'disabled-by-default-v8.cpu_profiler', 'blink.user_timing'] } });
  return { async stop() {
    await client.send('Tracing.end');
    await complete;
    const heap = (await client.send('HeapProfiler.stopSampling')).profile.head;
    await client.detach();
    const parts = threadsOfTrace(events), locate = await browserLocate(page, parts, heap);
    return { parts, heap, locate, raw: { traceEvents: events }, rawName: '.trace.json', note: 'Allocations are of the page thread alone' };
  } };
}

/** A development server serves each module changed, with its map at its end: the lines are read back through it. */
async function browserLocate(page, parts, heap) {
  const urls = new Set(), stack = [heap];
  for (const { profile } of parts) for (const n of profile.nodes) urls.add(n.callFrame.url);
  while (stack.length) { const n = stack.pop(); urls.add(n.callFrame.url); stack.push(...n.children ?? []); }
  const found = new Map();
  for (const url of urls) {
    if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url ?? '')) continue;
    const text = await page.evaluate(async url => (await fetch(url)).text(), url);
    const inline = /\/\/# sourceMappingURL=data:application\/json[^,]*base64,([A-Za-z0-9+/=]+)\s*$/.exec(text)?.[1];
    found.set(url, { file: new URL(url).pathname.slice(1), map: inline && new SourceMap(JSON.parse(Buffer.from(inline, 'base64').toString())) });
  }
  return ({ url, lineNumber = 0, columnNumber = 0 }) => {
    const held = found.get(url);
    return held ? { file: held.file, line: (held.map?.findEntry(lineNumber, columnNumber).originalLine ?? lineNumber) + 1 } : { file: url ?? '', line: lineNumber + 1 };
  };
}

const ask = words => parse(words);
const turn = host => host.turn ? host.turn() : pause(20);

/** Until nothing is late and every request has its answer, three looks in a row. */
async function settle(host, mostMs) {
  const until = performance.now() + mostMs;
  for (let still = 0; still < 3;) {
    await turn(host);
    const { numbers } = await host.run(ask(['frame']));
    still = !numbers.late && numbers.requests === numbers.replies ? still + 1 : 0;
    if (performance.now() > until) return { settled: false, late: numbers.late };
  }
  return { settled: true };
}

async function frame(host, request) {
  const { out, ...flags } = request.flags;
  const value = await host.run({ ...request, flags });
  const { trace, ...rest } = value, { png, width, height } = await linePicture(trace);
  // An agent's server takes the picture from the answer itself, and saves it.
  if (host.register && !out) return { ...rest, width, height, png: png.toString('base64'), trace };
  const file = out ?? '.almagest-frame-line.json', picture = file.replace(/\.json$/, '') + '.png';
  writeFileSync(picture, png);
  writeFileSync(file, encode(trace));
  return { ...rest, picture, out: file };
}

async function hot(host, { args: [, frames], flags }) {
  if (host.built) {
    throw Object.assign(Error('profile hot needs source paths and inline source maps from the development server, or --on twin. A built page ships bundled files without them.'), { status: 2, kind: 'dev-server-only' });
  }
  if (!host.turn && !host.profiled) usage('profile hot needs a visit the tool opened: on twin, soft or chip');
  if (frames !== undefined && !(Number.isSafeInteger(+frames) && +frames > 0)) usage('Give a whole number of frames, such as profile hot 20');
  await settle(host, Number(flags.within ?? 30) * 1000);
  const full = await hotFiles(host, frames === undefined ? HOT_FRAMES : +frames);
  if (!full.frames) usage('No frame was drawn for a step of the wheel. Run frame for what the page is doing');
  const every = full.files.filter(f => f.everyFrame), some = full.files.filter(f => !f.everyFrame && f.framesRun);
  const artifact = save(encode(full), 'json', flags.out, [full.files.length], host.register);
  return {
    summary: `${every.length} files ran in each of ${full.frames} frames, ${some.length} in some, ${full.files.length - every.length - some.length} in makers alone`,
    frames: full.frames, threads: full.threads, file: artifact.file,
    everyFrame: every.slice(0, 30).map(f => ({ file: f.file, bytesPerFrame: f.bytesPerFrame, callsPerFrame: f.callsPerFrame })),
    ...every.length > 30 && { omitted: every.length - 30 },
  };
}

export async function profileBare(host, request, early) {
  const { args: [action, ...rest], flags } = request;
  if (action === 'diff') {
    const [before, after] = rest.map(file => JSON.parse(readFileSync(file, 'utf8')));
    if (!before.functions || !after.functions) usage('Give two files of profile cpu or load: their full list, or the --out file');
    return differences(before, after);
  }
  if (action === 'frame') return frame(host, request);
  if (action === 'hot') return hot(host, request);
  if (action !== 'cpu' && action !== 'load') usage('Try profile cpu, frame, load, hot or diff');
  if (host.built) {
    throw Object.assign(Error(`profile ${action} needs source paths and inline source maps from the development server, or --on twin. A built page ships bundled files without them.`), { status: 2, kind: 'dev-server-only' });
  }
  if (!host.turn && !host.profiled) usage('profile ' + action + ' needs a visit the tool opened: on twin, soft or chip');
  const sampler = early ?? (host.profiled ? await browserSampler(host.profiled) : await twinSampler());
  const began = performance.now();
  let arrived, refused, sampled;
  try {
    if (action === 'load') {
      const within = Number(flags.within ?? 120);
      arrived = await settle(host, within * 1000);
      if (rest.length) {
        // A visit that is refused or late is what the samples are of: it is said in the answer beside them.
        refused = await host.run(ask(['go', ...rest, '--within', String(within)])).then(() => undefined, error => error.message);
        arrived = await settle(host, within * 1000);
      }
    } else {
      const until = began + Number(flags.seconds ?? 5) * 1000;
      while (performance.now() < until) await turn(host);
    }
  } finally { sampled = await sampler.stop(); }
  const tookMs = Math.round(performance.now() - began);
  const systems = plugFiles(process.cwd()).map(file => {
    const folder = relative(process.cwd(), file).replace(/plug\.ts$/, '');
    return [folder, /id:\s*'([^']+)'/.exec(readFileSync(file, 'utf8'))?.[1] ?? folder];
  });
  const full = { ...byFunction(sampled.parts, sampled.locate, systems), allocations: byPlace(sampled.heap, sampled.locate) };
  const shape = [full.functions.length];
  const artifact = save(encode(full), 'json', flags.out, shape, host.register);
  const rawFile = artifact.file.replace(/\.json$/, '') + sampled.rawName;
  const raw = save(encode(sampled.raw), 'json', rawFile, shape, host.register);
  const short = f => ({ name: f.name, at: f.file + ':' + f.line, selfMs: f.selfMs, totalMs: f.totalMs });
  // What Node does to load and run the program is in the full list; the answer keeps to the engine.
  const ours = f => f.file.startsWith('src/'), top = full.functions.filter(ours).slice(0, 14);
  return {
    summary: `${action} ${tookMs} ms, ${top[0] ? 'most in ' + top[0].name + ' (' + top[0].file + ':' + top[0].line + ')' : 'no samples of code'}`,
    tookMs, ...arrived, ...refused && { refused }, collectionMs: full.collectionMs, threads: full.threads.slice(0, 8), functions: top.map(short),
    under: [...full.functions].sort((a, b) => b.totalMs - a.totalMs).filter(ours).slice(0, 8).map(short),
    makers: full.makers.slice(0, 8), systems: full.systems.slice(0, 5), areas: full.areas.slice(0, 6),
    longestTasks: full.longestTasks.filter(t => t.thread !== 'outside the engine').slice(0, 3),
    allocations: full.allocations.filter(ours).slice(0, 6).map(a => ({ name: a.name, at: a.file + ':' + a.line, bytes: a.bytes })),
    full: artifact.file, forViewer: raw.file, note: sampled.note,
  };
}
