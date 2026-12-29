import { noteFault } from '../../../core/workers/spawn';
import { attemptAsync, succeeded } from '../../../core/result';
import { unit } from '../../../engine/simulate/solid/geometry/vec';
import { universeFrame } from '../../../core/physics/frames/coordinates';
import { USUAL_UNIVERSE } from '../../../core/random/universe';
import { openCatalogue } from '../../../universe/catalogue';
import { selectedView } from '../../../engine/render/views/view-choice.dev';
import { resolveStar } from '../../../search/distance/far';
import { specOf } from '../../../search/find';
import { galaxyIn } from '../../../session/galaxy/frame';
import { unusable, type Answer } from '../../../session/agent-tools/answer';
import type { PageAsk } from '../../../ui/page/verbs.dev';
import { eyeOf, visitEye } from '../../flight/eye';
import { LEAST_GROUPS } from '../bench/compare.dev';
import { SCENES, SCENE_SET, MOVES } from '../bench/scenes.dev';
import { baseline, costs, compareRuns, type Reading, type Trial } from '../bench/repeated.dev';
import { sumAdditions } from '../bench/reference.gpu';
import { round } from '../frame/stats.dev';
import { arrive } from './arrival.dev';
import { meter } from './measure.gpu';

const aliases: Record<string, string> = { web: 'cluster', star: 'system', world: 'planet' };
const motions = ['rest', 'travel'] as const;
const routes = ['all', ...SCENES.map(p => p.id), ...Object.keys(aliases)];
const limitS = 60;

export async function bench({ session, request: { live, args, flags, seed, how } }: PageAsk): Answer {
  const [route = ''] = args, runs = Number(flags.runs ?? LEAST_GROUPS);
  if (route === 'list' && args.length === 1) return succeeded({ routes, motions, lines: [routes.join(', ')] });
  if (args.length !== 1 || !routes.includes(route)) return unusable('Choose a route with bench list');
  if (!Number.isSafeInteger(runs) || runs < (flags.against ? 2 : 1)) return unusable('Give --runs a positive whole number, at least two to compare');
  if (seed !== USUAL_UNIVERSE) return unusable('Open the benchmark universe with --seed ' + USUAL_UNIVERSE);
  if (!live) return unusable('Open a visit before running a route');
  const { camera, gpu, clock } = session;
  const info = gpu.adapter?.info;
  const device = [info?.vendor, info?.architecture, info?.device, info?.description, navigator.userAgent].join('|');
  const widthPx = camera.width, heightPx = camera.height;
  const places = SCENES.filter(p => route === 'all' || p.id === (aliases[route] ?? route));
  const rows: Reading[] = places.flatMap(p => motions.map(motion => ({ place: p.id, motion, runs: [] })));
  const settings = { how, view: selectedView(session), debug: session.debug, start: 'full camera reply, first measured ground fixed across runs', sumAdditions, frames: motions.map(m => MOVES[m].frames) };
  const conditions = { route, version: SCENE_SET, seed, device, widthPx, heightPx, settings };
  const old = flags.against && baseline(flags.against, conditions, rows);
  if (old && !old.ok) return old;
  if (old && !info?.vendor && !info?.device) return unusable('This browser does not identify the device for comparison');
  for (const place of places) {
    if (!old || place.group !== 'surface') continue;
    const prior = old.value.filter(row => row.place === place.id);
    const heightM = prior[0]!.originHeightM;
    if (!Number.isFinite(heightM) || prior.some(row => row.originHeightM !== heightM)) return unusable('Use one measured ground height for ' + place.id);
    for (const row of rows) if (row.place === place.id) row.originHeightM = heightM;
  }
  const sky = openCatalogue({ seed }), root = universeFrame();
  const before = { frame: session.flightFrames().scene, params: session.params };
  const saved = eyeOf(session), start = structuredClone(camera), instant = clock.now, capped = session.uncapped;
  const opened = await meter(session, live);
  if (!opened.ok) return opened;
  const probe = opened.value;
  const readings: { place: string; motion: string; run: number; start: object; frames: Trial[] }[] = [];
  const runRoute = async (): Answer => {
    session.uncapped = false;
    await probe.ready();
    for (let run = 1; run <= runs; run++) for (const place of places) {
      const found = galaxyIn(sky, root, place.where.galaxy);
      if (!found.ok) return unusable(place.id + ' could not open. ' + found.error.message);
      clock.now = place.moment;
      session.leave();
      session.orbitIn(found.value);
      let advance = () => {};
      let surface: ((first: typeof camera) => number | undefined) | undefined;
      if (place.where.star) {
        const star = resolveStar(place, sky, how);
        if (!star) return unusable('The catalogue did not return ' + place.number);
        const trip = await session.visit();
        trip.stars.asSeeded(true);
        trip.stars.open({ ...specOf(star), at: star.at, in: star.in, star: true });
        const chosen = trip.choose(place.where.body ?? '');
        if (!chosen.ok) return unusable(place.number + ' could not open. ' + chosen.error.message);
        advance = () => trip.stars.update();
        const view = place.view;
        if (view.kind === 'ground' || view.kind === 'plants') surface = first => trip.heightM(view.body, unit(first.place!.at.offset));
      }
      const here = rows.filter(row => row.place === place.id);
      const arrived = await arrive(session, live, place, Number(flags.within ?? limitS) * 1000, advance, surface, here[0]!.originHeightM);
      if (!arrived.ok) return arrived;
      const { path, start } = arrived.value;
      if (surface) for (const row of here) row.originHeightM = start.heightM;
      const warm = await probe.frame(path('rest', 0), advance);
      if (!warm.ok) return warm;
      for (const motion of motions) {
        const frames: Trial[] = [], { lead, frames: count } = MOVES[motion];
        for (let i = -lead; i < count; i++) {
          if (camera.width !== widthPx || camera.height !== heightPx || clock.now !== place.moment) return unusable('Size or clock changed during the route');
          const sample = await probe.frame(path(motion, i), advance);
          if (!sample.ok) return sample;
          if (i >= 0) frames.push(sample.value);
        }
        here.find(r => r.motion === motion)!.runs.push(costs(frames));
        readings.push({ place: place.id, motion, run, start, frames });
      }
    }
    const comparison = old ? compareRuns(old.value, rows) : undefined;
    const lines = comparison ? ['place motion metric | old | new | change | verdict', ...comparison.map(c =>
      [c.place + ' ' + c.motion + ' ' + c.metric + ' ' + c.stat, round(c.old), round(c.new), round(c.change), c.verdict].join(' | '))]
      : rows.map(row => {
        const cost = costs(readings.filter(r => r.place === row.place && r.motion === row.motion).flatMap(r => r.frames));
        const show = (sample: typeof cost.pageMs) => sample ? [sample.median, sample.p95, sample.worst].map(n => round(n)).join('/') : 'unavailable';
        return [row.place, row.motion, 'median/p95/worst ms', 'page', show(cost.pageMs), 'worker', show(cost.workerMs), 'chip', show(cost.chipMs), 'sum', show(cost.sumMs), 'unfinished count', show(cost.late)].join(' ');
      });
    return succeeded({ ...conditions, build: live.build, runs, lines, rows, readings, comparison,
      stops: places.map(p => ({ place: p.id, address: p.number, momentTicks: String(p.moment), view: p.view })),
      note: 'Surface paths use the first measured height, or the one from --against. Each start records the height seen then in measuredM. Work still arriving is measured. Late counts unfinished work. Twin heap estimates include workers and measurement. Heap change is net. Row allocations count new worker storage. Rays and steps per ray are not in yet on the bare renderer. Null means unavailable.',
      units: { pageMs: 'ms', workerMs: 'ms', chipMs: 'ms', sumMs: 'ms', chipPerSum: 'ratio', allocatedRowBytes: 'bytes/frame', heapChangeBytes: 'bytes/frame', allocatedHeapBytes: 'bytes/frame', reclaimedHeapBytes: 'bytes/frame', sentBytes: 'bytes/frame', jobs: 'count/frame', buffersMade: 'count/frame', buffersSent: 'count/frame', late: 'count', heightM: 'm', measuredM: 'm', originHeightM: 'm', rays: 'count/frame', stepsPerRay: 'steps/ray' },
      summary: { runs, frames: readings.reduce((n, r) => n + r.frames.length, 0), real: comparison?.filter(c => c.verdict === 'real').length } });
  };
  try {
    const result = await attemptAsync(runRoute, cause => ({ kind: 'usage', say: 'Route failed. ' + String(cause) } as const));
    return result.ok ? result.value : result;
  } finally {
    probe.close();
    session.leave();
    session.orbitIn(before);
    clock.now = instant;
    for (const key of Object.keys(camera) as (keyof typeof camera)[]) if (!(key in start)) delete camera[key];
    Object.assign(camera, start);
    const restored = await visitEye(session, saved);
    if (!restored.ok) noteFault(restored.error.message);
    session.uncapped = capped;
    session.markDirty();
  }
}
