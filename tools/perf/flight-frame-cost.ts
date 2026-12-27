// The bare engine's frame on the processor, along the flight: the worker's choice (FlightScene.move) and the page's draw on a device that does nothing.
// Says, for each stage, the time and the bytes a frame and which files take them. No browser and no graphics chip.
// Run by flight-profile.mjs, which builds it into one file.
import { readFileSync, writeFileSync } from 'node:fs';
import { SourceMap } from 'node:module';
import { Session } from 'node:inspector/promises';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../../src/makers/alien/ossar-code';
import { cloudJobs } from '../../src/engine/body/cloud-work';
import { systemJobs } from '../../src/engine/body/system-work';
import { giantJobs } from '../../src/kinds/planet/giants/jobs';
import { stirring } from '../../src/engine/volume/tiles';
import { galaxyJobs } from '../../src/engine/galaxy-work';
import { auroraSource } from '../../src/kinds/aurora/index';
import { EARLY, WEB } from '../../src/kinds/early/jobs';
import { smallWork } from '../../src/kinds/small/pages';
import { starLight } from '../../src/kinds/star/star-light';
import { solidsOf } from '../../src/engine/solid/near';
import { crustJobs } from '../../src/kinds/star/crust';
import { feedingJobs } from '../../src/kinds/star/feeding';
import { shellJobs } from '../../src/kinds/star/shell-points';
import { lineJobs } from '../../src/kinds/star/white-corona';
import { threadJobs } from '../../src/kinds/star/corona';
import { FlightScene } from '../../src/app/flight-scene';
import { prepareFlight } from '../../src/app/flight-frames';
import { answer, type CrewCall, type CrewNews } from '../../src/engine/crew';
import { GROUND_MAP } from '../../src/engine/fields/near';
import { FlatHost, FlatScene } from '../../src/engine/flat';
import { placing } from '../../src/engine/place';
import { growing } from '../../src/engine/skeleton';
import { KINDS } from '../../src/kinds';
import { takeMap, type MapNote } from '../../src/kinds/planet/living/relief';
import { planetJobs } from '../../src/kinds/planet/living/work';
import { GLYPHS } from '../../src/ui/dots';
import { universeFlight } from '../../src/session/universe-flight';
import { openCatalogue } from '../../src/universe/catalogue';
import { nothing } from './no-device';

const flag = (name: string, other: string) => { const i = process.argv.indexOf(name); return i < 0 ? other : process.argv[i + 1]!; };
const FRAMES = Number(flag('--frames', '200')), WIDTH = 1512, HEIGHT = 945, FPS = 1000, root = process.argv[2]!;
const bundle = fileURLToPath(import.meta.url), map = new SourceMap(JSON.parse(readFileSync(`${bundle}.map`, 'utf8')));
// The jobs that the engine's own worker answers (src/kinds/worker.ts).
const run = answer([...KINDS, placing(KINDS), growing(KINDS), galaxyJobs, ...solidsOf(KINDS), stirring, EARLY, WEB, smallWork, starLight, auroraSource,
  crustJobs, feedingJobs, threadJobs, lineJobs, shellJobs, planetJobs, giantJobs, systemJobs, cloudJobs]), due: (() => void)[] = [];
const { canvas, device } = nothing();
(globalThis as { Worker?: unknown }).Worker = class {
  onmessage!: (result: { data: unknown }) => void;
  terminate() {}
  postMessage(message: CrewCall | CrewNews) {
    if ('topic' in message) { if (message.topic === GROUND_MAP) takeMap(message.value as MapNote); return; }
    due.push(() => this.onmessage({ data: run(message).reply }));
  }
};
// What the makers answer comes between frames and is not counted.
const rest = async () => { while (due.length) due.shift()!(); await new Promise(done => setImmediate(done)); };

const said = (line: string) => process.stderr.write(`${(performance.now() / 1000).toFixed(0)} s: ${line}\n`);
said('preparing the web');
const film = await prepareFlight(openCatalogue(), WIDTH, HEIGHT, FPS, 'profile', () => performance.now());
const scene = new FlightScene(film, film.webSpace, GLYPHS, true), drawn = new FlatScene(), host = await FlatHost.create(device, canvas);
const errors = new Set<string>(), warn = console.warn;
console.warn = (line: unknown) => { const key = String(line).split(' — ').at(-1)!; if (!errors.has(key)) { errors.add(key); warn(line); } };
const frame = async (index: number) => {
  const { chosenWeb: _, ...picture } = await scene.move(index);
  const transfer: ArrayBuffer[] = [], edits = scene.out.take(transfer);
  drawn.apply({ ...picture, spaces: scene.out.spaces, edits, workerMs: 0 });
  if (picture.web) host.catalogue.update(picture.web, drawn.marks.stride);
  else host.catalogue.count = picture.row.galaxies;
  host.draw(drawn, picture.camera, picture.frames, true);
};

said('the web is there');
const legs = universeFlight(film.route, FPS).legs, stages = new Map<string, [number, number]>();
for (const leg of legs) if (!stages.has(leg.stage)) stages.set(leg.stage, [leg.first, leg.last]);
const session = new Session();
session.connect();
await session.post('Profiler.enable');
await session.post('HeapProfiler.enable');
await session.post('Profiler.setSamplingInterval', { interval: 100 });
// A place in the one built file, told back to the file it was written in.
const name = (call: { url: string; lineNumber: number; columnNumber: number }) => {
  if (!call.url.endsWith('/run.mjs')) return '';
  const entry = map.findEntry(call.lineNumber, call.columnNumber) as { originalSource?: string };
  if (!entry.originalSource) return '';
  const from = entry.originalSource.replace('file://', '');
  const path = relative(root, resolve(dirname(bundle), decodeURIComponent(from)));
  return path.startsWith('src/') || path.startsWith('tools/') ? path : '';
};
const all: Record<string, unknown> = {};
for (const [stage, [first, last]] of stages) {
  // The middle of the leg, a frame of the film apart: what runs every frame and not what a first arrival makes.
  const from = Math.floor((first + last) / 2), at = (k: number) => Math.min(last, from + k);
  said(`${stage}: warming from frame ${from}`);
  for (let k = 0; k < 40; k++) { await frame(at(k)); await rest(); if (k % 10 === 0) said(`  frame ${k}`); }
  const times: number[] = [], files = new Map<string, number>(), bytes = new Map<string, number>(), functions = new Map<string, number>();
  said(`${stage}: timing`);
  await session.post('Profiler.start');
  for (let k = 0; k < FRAMES; k++) { const start = performance.now(); await frame(at(40 + k)); times.push(performance.now() - start); await rest(); }
  const { profile } = await session.post('Profiler.stop');
  await session.post('HeapProfiler.startSampling', { samplingInterval: 4096, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true } as never);
  for (let k = 0; k < FRAMES; k++) { await frame(at(40 + FRAMES + k)); await rest(); }
  const heap = (await session.post('HeapProfiler.stopSampling')).profile;
  const byId = new Map(profile.nodes.map(n => [n.id, n]));
  profile.samples!.forEach((id, i) => {
    const call = byId.get(id)!.callFrame, file = name(call), ms = (profile.timeDeltas![i] ?? 0) / 1000;
    if (!file || file.startsWith('tools/')) return;
    files.set(file, (files.get(file) ?? 0) + ms);
    const f = `${file}:${call.functionName || call.lineNumber}`;
    functions.set(f, (functions.get(f) ?? 0) + ms);
  });
  // What is allocated counts for the nearest function of ours: a builtin allocates for its caller.
  const walk = (node: typeof heap.head, owner: string) => {
    const own = name(node.callFrame) || owner;
    if (own) bytes.set(own, (bytes.get(own) ?? 0) + node.selfSize);
    for (const child of node.children) walk(child, own);
  };
  walk(heap.head, '');
  for (const key of bytes.keys()) if (key.startsWith('tools/')) bytes.delete(key);
  const top = (m: Map<string, number>, per: number, n = 14) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, Number((v / per).toFixed(3))] as const);
  const sorted = [...times].sort((a, b) => a - b), total = [...bytes.values()].reduce((a, b) => a + b, 0);
  console.log(`\n== ${stage}: middle ${sorted[FRAMES >> 1]!.toFixed(2)} ms a frame, ${(total / FRAMES / 1024).toFixed(1)} KiB a frame`);
  console.log(' self ms a frame'); for (const [f, v] of top(files, FRAMES)) console.log(`  ${v.toFixed(3)}  ${f}`);
  console.log(' bytes a frame'); for (const [f, v] of top(bytes, FRAMES)) console.log(`  ${v.toFixed(0)}  ${f}`);
  all[stage] = { ms: sorted[FRAMES >> 1], bytes: total / FRAMES, files: Object.fromEntries(top(files, FRAMES, 40)), allocated: Object.fromEntries(top(bytes, FRAMES, 40)), functions: Object.fromEntries(top(functions, FRAMES, 40)) };
}
console.log('stages of the flight:', [...stages.keys()].join(', '));
if (process.argv.includes('--json')) writeFileSync(flag('--json', ''), JSON.stringify(all, null, 1));
process.exit(0);
