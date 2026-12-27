import { writeFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { cameraFocalPx } from '../../src/core/camera';
import { faceOf } from '../../src/core/cube';
import type { Vec3 } from '../../src/core/frames';
import { TURN_ROOM, type BareRequest } from '../../src/engine/bare-choice';
import { answer, type CrewCall, type CrewNews } from '../../src/engine/crew';
import { DEBUG } from '../../src/engine/config/debug-overlay';
import { GROUND_MAP } from '../../src/engine/fields/near';
import { placing } from '../../src/engine/place';
import { growing } from '../../src/engine/skeleton';
import { stopWork, supplyWorkers, work } from '../../src/engine/work';
import { KINDS } from '../../src/kinds';
import { patchOf, reads, texelKm, TEXEL_PX, type GroundView } from '../../src/kinds/planet/land/ask';
import { pageMaker } from '../../src/kinds/planet/land/page-maker';
import type { PageTable } from '../../src/kinds/planet/land/table';
import { planetJobs } from '../../src/kinds/planet/living/work';
import { takeMap, type MapNote } from '../../src/kinds/planet/living/relief';
import { FlatBodies } from '../../src/session/bare/bodies';
import { SIDE, type FlatGround } from '../../src/session/bare/ground';
import { BareSelection } from '../../src/session/bare/selection';
import { FlatThings } from '../../src/session/bare/things';
import { OpenWorlds } from '../../src/session/plug/worlds';
import { eyesAhead } from '../../src/session/flight-ahead';
import { flightFrame } from '../../src/session/flight-frame';
import { destination, universeFlight } from '../../src/session/universe-flight';
import { FramesNow } from '../../src/engine/items';
import { groundOf } from '../../src/engine/surface/frame';
import { GLYPHS } from '../../src/ui/dots';
import { openCatalogue } from '../../src/universe/catalogue';

const FPS = 1000, WIDTH = 1512, HEIGHT = 945, HANDS = Number(process.env.FILLING_HANDS ?? 6), KIND = process.env.FILLING_PAGES === 'whole' ? undefined : SIDE;
interface Inner { table: PageTable; heights: { low: Float32Array; high: Float32Array } }

/** The level drawn and the level wanted on the ground behind places in the middle third of the picture. */
function middle(ground: FlatGround, view: GroundView) {
  const { table, heights } = ground as unknown as Inner, radiusKm = ground.radiusM / 1000, widthKm = texelKm(radiusKm);
  let most = 0, seen = 0;
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
    const px = x * WIDTH / 12, py = y * HEIGHT / 12, [right, down, back] = view.axes;
    const way = [0, 1, 2].map(i => right[i]! * px + down[i]! * py - back[i]! * view.focalPx), l = Math.hypot(...way);
    const u = way.map(v => v / l), b = u.reduce((s, v, i) => s + v * view.eye[i]!, 0), c = view.eye.reduce((s, v) => s + v * v, 0) - radiusKm ** 2, d = b * b - c;
    if (d < 0 || -b - Math.sqrt(d) < 0) continue;
    const at = view.eye.map((e, i) => (e + u[i]! * (-b - Math.sqrt(d))) / radiusKm) as Vec3, f = faceOf(at);
    let drawn = -1, wanted = 0, low = -30, high = 30;
    for (let level = 0; level < 24; level++) {
      const n = 2 ** level, i = Math.min(n - 1, Math.floor((f.u + 1) * n / 2)), j = Math.min(n - 1, Math.floor((f.v + 1) * n / 2));
      const slot = drawn === level - 1 ? table.find({ ball: 0, face: f.face, level, i, j }) : -1;
      if (slot >= 0) { drawn = level; low = heights.low[slot]!; high = heights.high[slot]!; }
      wanted = level;
      if (!reads(view, radiusKm, low, TEXEL_PX, { ...patchOf(radiusKm, f.face, level, i, j), low, high }, widthKm(level + 1))) break;
    }
    seen++;
    most = Math.max(most, wanted - drawn);
  }
  return seen ? most : null;
}

interface Marks { things: { placer: { missing: number; held: Map<string, { there: boolean; far: number; cell: { layer?: number }; kind: (typeof KINDS)[number] }> } } }
/** Cells of things within so many metres of the eye that lack their marks. */
const NEAR_M = 60;
const nearLate = ({ things }: Marks) => [...things.placer.held.values()].filter(({ there, far, kind, cell }) => {
  const { cellM } = kind.place!.layers[cell.layer ?? 0]!;
  return !there && far < 1 && cellM * (0.5 / (1 - far) - 1) < NEAR_M;
}).length;

const say = (rows: object[]) => { console.log([Object.keys(rows[0]!), ...rows.map(r => Object.values(r))].map(r => r.map(v => String(v).padEnd(11)).join(' ')).join('\n')); };

it('says how the ground and the things fill in while one comes down, at the flight\'s own speed', async () => {
  vi.stubGlobal('navigator', { hardwareConcurrency: HANDS + 2 });
  const run = answer([placing(KINDS), growing(KINDS), planetJobs]), due: { atMs: number; tell(): void }[] = [];
  const spent = new Map<string, number[]>(), made = new Map<string, number>();
  let now = 0, busy = 0, asideMs = 0;
  // The makers work in a time of their own: a job ends as long after its hand was free as it took here.
  supplyWorkers(() => {
    let free = 0;
    const hand = { onmessage(_: unknown) {}, terminate() {}, postMessage(message: CrewCall | CrewNews) {
      if ('topic' in message) { if (message.topic === GROUND_MAP) takeMap(message.value as MapNote); return; }
      const start = performance.now(), { reply } = run(message), ms = performance.now() - start;
      const kind = message.source === 'place' ? 'place ' + (message.data as { kind: string }).kind : message.job;
      if (!spent.has(kind)) spent.set(kind, []);
      spent.get(kind)!.push(ms);
      const key = kind + JSON.stringify(message.data);
      made.set(key, (made.get(key) ?? 0) + 1);
      free = Math.max(free, now) + ms;
      busy += ms;
      asideMs += ms;
      due.push({ atMs: free, tell: () => hand.onmessage({ data: reply }) });
    } };
    return hand as unknown as Worker;
  });
  const { route } = await destination(openCatalogue(), () => {}), path = universeFlight(route, FPS), all: object[] = [];
  const ahead = process.env.FILLING_AHEAD === '0' ? undefined : eyesAhead(index => flightFrame(route, path.step(index), WIDTH, HEIGHT), FPS);
  const downs = path.legs.flatMap((leg, i) => leg.stage === 'descent' ? [i] : []);
  for (const [nth, first] of downs.entries()) {
    if (process.env.FILLING_DESCENT && Number(process.env.FILLING_DESCENT) !== nth + 1) continue;
    stopWork(); due.length = 0; spent.clear(); made.clear(); busy = 0;
    const leg = path.legs[first]!, arrived = leg.last, end = Math.min(path.totalFrames, path.legs.slice(first).find(l => l.stage === 'climb')?.first ?? path.totalFrames);
    const bodies = new FlatBodies(() => {}, () => KIND ? pageMaker(KIND) : pageMaker());
    const placed = new FlatThings(work(), () => {}), marks = placed as unknown as Marks;
    const world = new BareSelection(bodies, new OpenWorlds({ things: placed })), rows: Record<string, number | string | null>[] = [];
    const steps: number[] = [];
    let sent = true, next = leg.first, doneS: number | null = null, coarse = 0, patchesNow = 0;
    now = 1000 * leg.first / FPS;
    const from = now, wall = performance.now();
    while (now * FPS / 1000 < end + Number(process.env.FILLING_AFTER_S ?? 12) * FPS) {
      const index = Math.min(end, Math.floor(now * FPS / 1000)), eye = flightFrame(route, path.step(index), WIDTH, HEIGHT), { camera, frames, galaxy, bodies: scene } = eye;
      const request: BareRequest = { address: 'spot', time: scene!.time, camera, frames, bodies: scene!, viewChanged: true, room: TURN_ROOM, ahead: ahead?.(index),
        ...sent && { font: GLYPHS }, debug: { ...DEBUG, showAxesAndDustBox: false } };
      sent = false;
      asideMs = 0;
      const start = performance.now(), selected = world.select(request, { view: path.step(index).view, things: eye.things });
      selected.finish();
      world.out.take([]);
      const ms = performance.now() - start - asideMs;
      expect(selected.error).toBe('');
      steps.push(ms);
      now += ms + 0.3;
      due.sort((a, b) => a.atMs - b.atMs);
      while (due.length && due[0]!.atMs <= now) due.shift()!.tell();
      await new Promise(done => setImmediate(done));
      const own = groundOf(scene!, route.systems[nth ? 2 : 1]!.planet.id), seen = new FramesNow(camera, frames, scene!.time).in(own);
      const ground = [...(bodies as unknown as { grounds: Map<string, FlatGround> }).grounds].find(([key]) => key.includes(own))?.[1];
      const lack = ground && seen ? middle(ground, { eye: seen.eye.map(x => x / 1000) as Vec3, axes: seen.axes as [Vec3, Vec3, Vec3], widthPx: WIDTH, heightPx: HEIGHT, focalPx: cameraFocalPx(camera) }) : null;
      if (lack !== null) coarse = Math.max(coarse, lack);
      if (index >= arrived && doneS === null && !selected.groundLate) doneS = (now - 1000 * arrived / FPS) / 1000;
      patchesNow = selected.patches;
      if (index >= next || index === end && now >= next * 1000 / FPS) {
        rows.push({ s: Number(((now - 1000 * arrived / FPS) / 1000).toFixed(1)), stage: path.step(index).stage, view: path.step(index).view, groundLate: selected.groundLate, patches: patchesNow,
          thingsLate: marks.things.placer.missing, nearLate: nearLate(marks), plants: placed.skeletons.drawn, plantsLate: placed.skeletons.missing, plantLines: placed.skeletons.lines, things: selected.count, coarseMiddle: coarse, stepMs: Number((steps.reduce((s, x) => s + x, 0) / steps.length).toFixed(1)), pages: ['page', 'patch', 'deep'].reduce((n, job) => n + (spent.get(job)?.length ?? 0), 0) });
        coarse = 0; steps.length = 0;
        next = Math.max(next + FPS, Math.ceil(now * FPS / 1000));
      }
      if (performance.now() - wall > 250_000) break;
    }
    console.log('Descent ' + (nth + 1) + ', hands ' + HANDS);
    say(rows);
    const jobs = Object.fromEntries([...spent].map(([kind, ms]) => { const s = [...ms].sort((a, b) => a - b); return [kind, { jobs: s.length, middleMs: s[s.length >> 1]!.toFixed(2), worstMs: s.at(-1)!.toFixed(1), allS: (s.reduce((a, b) => a + b, 0) / 1000).toFixed(2) }]; }));
    say(Object.entries(jobs).map(([kind, r]) => ({ kind, ...r })));
    const twice = [...made.values()].filter(n => n > 1).length;
    console.log('Ground whole after arriving, s', doneS, 'hands busy', (busy / (HANDS * (now - from))).toFixed(2), 'made twice', twice, 'failed', work().count.failed);
    all.push({ rows, jobs, doneS });
  }
  if (process.env.FILLING_OUT) writeFileSync(process.env.FILLING_OUT, JSON.stringify(all));
  stopWork();
  vi.unstubAllGlobals();
}, 900000);
