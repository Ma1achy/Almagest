import { profileMs } from '../../../../core/tape/profile';
import { attempt, type Result } from '../../../../core/result';
import { nextTurn } from '../../../../core/workers/turn';
import { startTimes } from '../../../../core/tape/start';
import { catalogueKey, quickGalaxy } from './key';
import { answering, heard, noteFault, spawn } from '../../../../core/workers/spawn';
import { TidalMap } from '../scene/deformation';
import { type TidalMapInputs } from '../scene/tides/sheet';
import { buildGalaxyScene, groupTides, isComposed, type GroupTides } from '../scene/galaxy-spec';
import { generateProceduralSplats, type GalaxyEmitOverrides, type GeneratedSplatBuffers } from '../presets/procedural/index';
import { galaxySteps, makeRemnants, type Blasts } from '../presets/procedural/emission';
import { isolated, assembleScene, emissionSettings, emitPlacedGalaxy } from '../presets/procedural/assembly';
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
  tides?: GroupTides;
}

let companion: Worker | undefined;
function progenitor(params: ProceduralGalaxyParams, map: Parameters<typeof emitPlacedGalaxy>[1],
  settings: GalaxyEmitOverrides, budget: number) {
  const data = emitPlacedGalaxy(params, map, settings);
  const stars = placedStars(data.structureCtx, map, budget);
  return { data, stars };
}

type CompanionFault = { kind: 'companion'; cause: unknown };
function dispatch<T>(worker: Worker, job: CompanionJob | StarJob | Blasts) {
  return new Promise<T | null>(resolve => {
    const lost = (cause: unknown) => {
      noteFault('The galaxy worker could not help. Making its part here.', String(cause));
      worker.terminate();
      companion = undefined;
      resolve(null);
    };
    worker.onmessage = (e: MessageEvent<T>) => resolve(e.data);
    worker.onerror = e => { e.preventDefault(); lost(e.message); };
    worker.onmessageerror = e => lost(e.type);
    const sent: Result<void, CompanionFault> = attempt(() => worker.postMessage(job), cause => ({ kind: 'companion', cause }));
    if (!sent.ok) lost(sent.error.cause);
  });
}

let said = 0;
function progress(times?: Record<string, number>) {
  return (share: number) => {
    if (times) {
      const phase = share === .02 ? 'gas' : share === .03 ? 'disc' : share === .28 ? 'groups' : share === .96 ? 'remnants' : share === .97 ? 'regions emitted' : '';
      if (phase) times[phase] = profileMs();
    }
    const now = profileMs();
    if (self.name !== 'sketch' && now - said > 60) { said = now; self.postMessage({ share }); }
  };
}

async function runSliced(
  params: ProceduralGalaxyParams,
  options: Parameters<typeof galaxySteps>[1],
  overrides: GalaxyEmitOverrides,
  send?: Parameters<typeof galaxySteps>[3],
) {
  const steps = galaxySteps(params, options, overrides, send, true);
  let part = steps.next();
  while (!part.done) {
    if (part.value === null) {
      await nextTurn();
      part = steps.next(null);
    } else {
      part = steps.next(await part.value);
    }
  }
  return part.value;
}

async function build(params: ProceduralGalaxyParams, reuse: boolean, times?: Record<string, number>) {
  const onShare = self.name === 'sketch' && !times ? undefined : progress(times);
  const worker = companion;
  if (!worker || reuse || isComposed(params) && !params.mergerActive) {
    if (!isComposed(params)) {
      const value = await runSliced(params, { onShare }, {});
      return { data: isolated(value, params) };
    }
    return { data: generateProceduralSplats(params, { onShare }) };
  }
  if (!params.mergerActive) {
    let pending: Promise<Float32Array<ArrayBuffer> | null> | undefined;
    const value = await runSliced(params, {
      onShare,
      onBirthsReady(ctx, resolved) {
        if (!companion || resolved <= 0 || params.enableCameraStars === false || params.scaffoldOnly ||
            params.subjectMode === 'star' || params.subjectMode === 'artefact') return;
        const anchors = ctx.gas ? ctx.anchors.filter(a => a.kind === 1) : [];
        pending = dispatch(worker, {
          ctx: {...ctx, gas: null, anchors, superbubbles: []}, resolved,
        });
      },
    }, {}, job => dispatch<ReturnType<typeof makeRemnants>>(worker, job));
    if (times) times.regions = profileMs();
    const data = isolated(value, params);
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
    const times: Record<string, number> | undefined = event.data.trace ? { request: profileMs() } : undefined;
    const run = async () => {
      if (times) times.start = profileMs();
      if (!companion && navigator.hardwareConcurrency >= 4 && self.name !== 'sketch') {
        const started = attempt(
          () => spawn('galaxy companion', () => new Worker(self.location.href, { type: 'module', name: childName }), () => {
            companion?.terminate();
            companion = undefined;
          }),
          (cause): CompanionFault => ({ kind: 'companion', cause }),
        );
        if (!started.ok) noteFault('Could not start the galaxy worker. Making its part here.', String(started.error.cause));
        else companion = started.value;
      }
      const result = await make(job, times);
      if (times) times.stars = profileMs();
      prepareMaps(result.data);
      if (times) times.maps = profileMs();
      return result;
    };
    const result = store && version && !job.reuseStars && self.name !== 'sketch'
      ? await store.through(version + '|galaxy|' + job.key, run) as PreparedScene : await run();
    if (times) self.postMessage({ times: { ...startTimes(), ...times, sent: profileMs() }, originMs: performance.timeOrigin });
    const { data, stars } = result;
    const transfer = [data.splats.buffer, data.residuals.buffer];
    if (stars) transfer.push(stars.buffer);
    self.postMessage(result, {transfer});
    if (isDynamicalMergerEnabled(job.params)) prewarm(job.params);
  }

  let prewarming: ProceduralGalaxyParams | undefined;
  function prewarm(params: ProceduralGalaxyParams) {
    const first = !prewarming;
    prewarming = params;
    if (!first) return;
    const warm = async () => {
      while (prewarming) {
        await nextTurn();
        if (prewarmMerger(prewarming)) prewarming = undefined;
      }
    };
    heard(warm().finally(() => { prewarming = undefined; }), 'Could not prepare the merger');

  }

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
