import { startTimes } from '../../../core/start';
import { catalogueKey, quickGalaxy } from './key';
import { answering } from '../../../core/spawn';
import { TidalMap, type TidalMapInputs } from '../scene/deformation';
import { buildGalaxyScene, groupTides, isComposed, type GroupTides } from '../scene/galaxy-spec';
import { galaxySteps, isolated, makeRemnants, type Blasts, assembleScene, emissionSettings, emitPlacedGalaxy, generateProceduralSplats, type GalaxyEmitOverrides, type GeneratedSplatBuffers } from '../presets/procedural/index';
import { CameraStarfieldRefiner, generateBaseStars, joinStars, placedStars, regionStars } from '../subsystems/stars/camera-starfield';
import { isDynamicalMergerEnabled, prewarmMerger } from '../sim/merger/sim';
import { RADIATIVE_SPLAT_3D_FLOATS, type ProceduralGalaxyParams } from '../types';

interface StarJob {
  ctx: GeneratedSplatBuffers['structureCtx'];
  resolved: number;
}

function resolveStars({ctx, resolved}: StarJob) {
  return generateBaseStars(ctx, resolved, ctx.params.nStellar, 1, ctx.anchors).buf;
}

interface CompanionJob {
  params: ProceduralGalaxyParams;
  settings: GalaxyEmitOverrides;
  map: TidalMapInputs;
  budget: number;
}

export interface PreparedScene {
  key: string;
  data: GeneratedSplatBuffers;
  stars?: Float32Array<ArrayBuffer>;
  /** A group's tides, worked out here. */
  tides?: GroupTides;
}

// The renderer permits one request in flight. Warm a single helper
// alongside the first edit, and fall back to local placement if nested
// workers are unavailable. The integrator and assembly run exactly once.
let companion: Worker | undefined;
function progenitor(params: ProceduralGalaxyParams, map: Parameters<typeof emitPlacedGalaxy>[1],
  settings: GalaxyEmitOverrides, budget: number) {
  const data = emitPlacedGalaxy(params, map, settings);
  // Dynamical progenitors have no equilibrium gas or gas birth sites.
  const stars = placedStars(data.structureCtx, map, budget);
  return { data, stars };
}

function dispatch<T>(worker: Worker, job: CompanionJob | StarJob | Blasts) {
  return new Promise<T | null>(resolve => {
    const failed = (e?: Event) => {
      e?.preventDefault();
      worker.terminate();
      companion = undefined;
      resolve(null);
    };
    worker.onmessage = (e: MessageEvent<T>) => resolve(e.data);
    worker.onerror = worker.onmessageerror = failed;
    try { worker.postMessage(job); } catch { failed(); }
  });
}

/** How far it is, for the page. The quick version beside the whole one keeps quiet. */
let said = 0;
function progress(times?: Record<string, number>) {
  return (share: number) => {
    if (times) {
      const phase = share === .02 ? 'gas' : share === .03 ? 'disc' : share === .28 ? 'groups' : share === .96 ? 'remnants' : share === .97 ? 'regions emitted' : '';
      if (phase) times[phase] = performance.now();
    }
    const now = performance.now();
    if (self.name !== 'sketch' && now - said > 60) { said = now; self.postMessage({ share }); }
  };
}

async function build(params: ProceduralGalaxyParams, reuse: boolean, times?: Record<string, number>) {
  const onShare = self.name === 'sketch' && !times ? undefined : progress(times);
  const worker = companion;
  // The stars of a scene of several, or of one that was carried off, are placed with their galaxies.
  if (!worker || reuse || isComposed(params) && !params.mergerActive) return { data: generateProceduralSplats(params, { onShare }) };
  if (!params.mergerActive) {
    let pending: Promise<Float32Array<ArrayBuffer> | null> | undefined;
    const steps = galaxySteps(params, {
      onShare,
      onBirthsReady(ctx, resolved) {
        if (!companion || resolved <= 0 || params.enableCameraStars === false || params.scaffoldOnly ||
            params.subjectMode === 'star' || params.subjectMode === 'artefact') return;
        // Placement only needs the gas birth positions. Do not clone the
        // gas tables, vertical profiles or feedback shells.
        const anchors = ctx.gas ? ctx.anchors.filter(a => a.kind === 1) : [];
        pending = dispatch(worker, {
          ctx: {...ctx, gas: null, anchors, superbubbles: []}, resolved,
        });
      },
    }, {}, job => dispatch<ReturnType<typeof makeRemnants>>(worker, job));
    let part = steps.next();
    if (times) times.regions = performance.now();
    while (!part.done) part = steps.next(await part.value);
    const data = isolated(part.value, params);
    const field = await pending;
    if (!field) return { data };
    return { data, stars: joinStars([{ buf: field, count: field.length / RADIATIVE_SPLAT_3D_FLOATS }, regionStars(data.structureCtx)], false) };
  }
  const scene = buildGalaxyScene(params);
  const [a, b] = scene.galaxies;
  if (!a || !b || scene.galaxies.length !== 2 || !(b.map instanceof TidalMap))
    return { data: generateProceduralSplats(params) };
  const job: CompanionJob = {
    params: b.spec.params, map: b.map.m, budget: params.nStellar, settings: emissionSettings(params, scene, b.spec.params),
  };
  const secondary = dispatch<ReturnType<typeof progenitor>>(worker, job);
  const primary = progenitor(a.spec.params, a.map, emissionSettings(params, scene, a.spec.params), job.budget);
  const other = await secondary ?? progenitor(b.spec.params, b.map, job.settings, job.budget);
  return {
    data: assembleScene(params, scene, [primary.data, other.data]),
    stars: joinStars([primary.stars, other.stars]),
  };
}

export type Job = { trace?: boolean; key: string; reuseStars: boolean; params: ProceduralGalaxyParams };
async function make({ key, params, reuseStars }: Job, times?: Record<string, number>) {
  const { data, stars: placed } = await build(params, reuseStars, times);
  const stars = reuseStars ? undefined :
    new CameraStarfieldRefiner(false, 0, 0).setModel(
      key, data.structureCtx, data.resolvedStarLum1e6LsunR, placed,
    ).baseStars;
  // Arrays are owned by the receiving renderer after this call. Structure
  // tables use the same plain-data lookup path as the LOD worker.
  const result: PreparedScene = {key, data, stars, tides: groupTides(params)};
  return result;
}

interface Store { through(key: string, make: () => Promise<object>): Promise<object> }

export function startCatalogue(initial: (scenario: string | null) => ProceduralGalaxyParams, version: string, store: Store | undefined,
  prepareMaps: (data: GeneratedSplatBuffers) => void, revive: (ctx: Blasts['ctx']) => Blasts['ctx']) {
  async function prepare(event: MessageEvent<Job | { scenario: string | null; trace?: boolean }>) {
    let job: Job;
    if ('scenario' in event.data) {
      const full = initial(event.data.scenario);
      const params = self.name === 'sketch' ? quickGalaxy(full) : full;
      job = { key: catalogueKey(params), params, reuseStars: false };
      self.postMessage({ starting: job.key });
    } else job = event.data;
    const times: Record<string, number> | undefined = event.data.trace ? { request: performance.now() } : undefined;
    const run = async () => {
      if (times) times.start = performance.now();
      if (!companion && navigator.hardwareConcurrency >= 4 && self.name !== 'sketch') {
        try {
          companion = new Worker(self.location.href, { type: 'module', name: childName });
          companion.onerror = e => { e.preventDefault(); companion?.terminate(); companion = undefined; };
        } catch { /* Serial path. */ }
      }
      const result = await make(job, times);
      if (times) times.stars = performance.now();
      prepareMaps(result.data);
      if (times) times.maps = performance.now();
      return result;
    };
    const result = store && version && !job.reuseStars && self.name !== 'sketch'
      ? await store.through(version + '|galaxy|' + job.key, run) as PreparedScene : await run();
    if (times) self.postMessage({ times: { ...startTimes(), ...times, sent: performance.now() }, originMs: performance.timeOrigin });
    const { data, stars } = result;
    const transfer = [data.splats.buffer, data.residuals.buffer];
    if (stars) transfer.push(stars.buffer);
    self.postMessage(result, {transfer});
    if (isDynamicalMergerEnabled(job.params)) prewarm(job.params);
  }

  // After answering a merger edit, integrate the rest of that encounter's timeline while the worker
  // is idle, a few snapshots per task so that the next edit is never queued behind it. A scrub or
  // playback to any time then finds the simulation warm.
  let prewarming: ProceduralGalaxyParams | undefined;
  function prewarm(params: ProceduralGalaxyParams) {
    const first = !prewarming;
    prewarming = params;
    if (!first) return;
    const slice = () => {
      const p = prewarming;
      if (!p) return;
      if (prewarmMerger(p)) {
        prewarming = undefined;
        return;
      }
      setTimeout(slice, 0);
    };
    setTimeout(slice, 0);
  }

  // Reuse the same module URL so the browser only downloads one copy of
  // the emitter tables. A named child never creates another worker.
  const childName = 'almagest-companion';
  if (self.name === childName) {
    self.onmessage = ({ data }: MessageEvent<CompanionJob | StarJob | Blasts>) => {
      if ('donors' in data) {
        self.postMessage(makeRemnants({ctx: revive(data.ctx), donors: data.donors}));
        return;
      }
      if ('ctx' in data) {
        const stars = resolveStars(data);
        self.postMessage(stars, { transfer: [stars.buffer] });
        return;
      }
      const part = progenitor(data.params, new TidalMap(data.map), data.settings, data.budget);
      const transfer: ArrayBuffer[] = [part.data.splats.buffer, part.data.residuals.buffer, part.stars.buf.buffer];
      if (part.data.flowDisturbance) transfer.push(part.data.flowDisturbance.buffer);
      self.postMessage(part, { transfer });
    };
  } else {
    self.onmessage = answering(prepare);
  }
}
