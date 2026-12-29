import { answering } from '../../core/spawn';
import { TidalMap, type TidalMapInputs } from './scene/deformation';
import { buildGalaxyScene, groupTides, isComposed, type GroupTides } from './scene/galaxy-spec';
import { assembleScene, emissionSettings, emitPlacedGalaxy, generateProceduralSplats, type GalaxyEmitOverrides, type GeneratedSplatBuffers } from './procedural';
import { CameraStarfieldRefiner, generateBaseStars, joinStars, placedStars, regionStars } from './subsystems/camera-starfield';
import { isDynamicalMergerEnabled, prewarmMerger } from './sim/merger-sim';
import { RADIATIVE_SPLAT_3D_FLOATS, type ProceduralGalaxyParams } from './types';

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

function dispatch<T>(worker: Worker, job: CompanionJob | StarJob) {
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
const onShare = self.name === 'sketch' ? undefined : (share: number) => { const now = performance.now(); if (now - said > 60) { said = now; self.postMessage({ share }); } };

async function build(params: ProceduralGalaxyParams, reuse: boolean) {
  const worker = companion;
  // The stars of a scene of several, or of one that was carried off, are placed with their galaxies.
  if (!worker || reuse || isComposed(params) && !params.mergerActive) return { data: generateProceduralSplats(params, { onShare }) };
  if (!params.mergerActive) {
    let pending: Promise<Float32Array<ArrayBuffer> | null> | undefined;
    const data = generateProceduralSplats(params, {
      onShare,
      onBirthsReady(ctx, resolved) {
        if (resolved <= 0 || params.enableCameraStars === false || params.scaffoldOnly ||
            params.subjectMode === 'star' || params.subjectMode === 'artefact') return;
        // Placement only needs the gas birth positions. Do not clone the
        // gas tables, vertical profiles or feedback shells.
        const anchors = ctx.gas ? ctx.anchors.filter(a => a.kind === 1) : [];
        pending = dispatch(worker, {
          ctx: {...ctx, gas: null, anchors, superbubbles: []}, resolved,
        });
      },
    });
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

async function prepare(event: MessageEvent<{key: string; reuseStars: boolean; params: ProceduralGalaxyParams}>) {
  const {key, params} = event.data;
  const { data, stars: placed } = await build(params, event.data.reuseStars);
  const stars = event.data.reuseStars ? undefined :
    new CameraStarfieldRefiner(false, 0, 0).setModel(
      key, data.structureCtx, data.resolvedStarLum1e6LsunR, placed,
    ).baseStars;
  // Arrays are owned by the receiving renderer after this call. Structure
  // tables use the same plain-data lookup path as the LOD worker.
  const result: PreparedScene = {key, data, stars, tides: groupTides(params)};
  const transfer = [data.splats.buffer, data.residuals.buffer];
  if (stars) transfer.push(stars.buffer);
  self.postMessage(result, {transfer});
  if (isDynamicalMergerEnabled(params)) prewarm(params);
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
  self.onmessage = ({ data }: MessageEvent<CompanionJob | StarJob>) => {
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
  if (navigator.hardwareConcurrency >= 4 && self.name !== 'sketch') {
    try {
      companion = new Worker(self.location.href, { type: 'module', name: childName });
      companion.onerror = e => { e.preventDefault(); companion?.terminate(); companion = undefined; };
    } catch { /* Serial path. */ }
  }
  self.onmessage = answering(prepare);
}
