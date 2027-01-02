import { convert, UNIVERSE_CELL_PC, universeFrame, type Frame } from '../../../../core/physics/frames/coordinates';
import { BoundedMap } from '../../../../core/memory/cache';
import { jobKey } from '../../../../engine/run/jobs/queue';
import { cosmicInstantAt } from '../../../../universe/ages/cosmic-time';
import { attemptAsync, type Result } from '../../../../core/result';
import { heard } from '../../../../core/workers/spawn';
import { firstLightAt } from '../../../../universe/time/afterglow';
import { cameraPlace } from '../../../../engine/render/camera/flight/state';
import type { FlatScene } from '../../../../engine/render/debug-picture/scene';
import type { BareRequest } from '../../../../engine/render/frame/choice';
import type { OpenWorld, WorldHost } from '../../../../engine/render/level/open-world';
import type { Cell, WorldLevel } from '../../../../engine/render/level/world';
import { earlyReady } from '../core';
import type { PrimordialContext, PrimordialSpace } from '../picture';
import { waypointAtDistance } from './journey';
import type { ClusterHalo } from './map';
import type { CellFault } from '../../../../universe/rows';
import { clusterJobs, clusterRegion } from './clusters';

function universeFrameOf(request: BareRequest): Frame {
  if (request.frames.scene.kind === 'universe') return request.frames.scene;
  for (const frame of request.frames.known) {
    if (frame.kind === 'universe') return frame;
  }
  return universeFrame();
}

export function primordialWorld(host: WorldHost): OpenWorld {
  const faults: string[] = [];
  const info = new Map<string, object>();
  let changed = false;
  let meanSeed = -1;
  let deepFieldMean: Float32Array | undefined;
  let loadingMean = false;
  let meanFault: string | undefined;
  type Clusters = Result<readonly ClusterHalo[], CellFault | { kind: 'crew'; message: string }>;
  const clusters = new BoundedMap<string, Clusters>(16);
  const waiting = new Map<number, { key: string; abort: AbortController }>(), late = new Set<string>();
  const standing = new Map<number, { halos: readonly ClusterHalo[]; redshift: number }>();

  function contextAt(request: BareRequest, frame: Frame, view: string | undefined) {
    const seed = request.seed ?? host.seed;
    const place = convert(cameraPlace(request.camera, request.frames), frame);
    const cellMpc = (frame.cellSize * frame.unitPc) / UNIVERSE_CELL_PC;
    const unitMpc = frame.unitPc / UNIVERSE_CELL_PC;
    const eyeMpc: [number, number, number] = [
      place.cell[0] * cellMpc + place.offset[0] * unitMpc,
      place.cell[1] * cellMpc + place.offset[1] * unitMpc,
      place.cell[2] * cellMpc + place.offset[2] * unitMpc,
    ];
    const { how } = host;
    const epoch = cosmicInstantAt(host.mode === 'light-stopped' ? host.stoppedAt?.moment ?? request.time : request.time, how);
    const redshift = epoch.ok ? epoch.value.redshift : undefined;
    const region = redshift === undefined ? undefined : clusterRegion(seed, how, view, eyeMpc, redshift);
    let light: { halos: readonly ClusterHalo[]; redshift: number } | undefined;
    if (region) {
      const key = jobKey(clusterJobs, 'region', region);
      const answer = clusters.get(key);
      if (answer?.ok) {
        light = { halos: answer.value, redshift: region.redshift };
        standing.set(region.wideMpc, light);
      } else {
        light = standing.get(region.wideMpc);
        if (answer) faults.push(answer.error.message);
        else {
          late.add(`primordial/clusters ${region.cornerMpc.join(',')} Mpc`);
          const jobs = host.jobs?.();
          const last = waiting.get(region.wideMpc);
          if (jobs && last?.key !== key) {
            last?.abort.abort();
            const abort = new AbortController();
            waiting.set(region.wideMpc, { key, abort });
            heard(attemptAsync(() => jobs.request<Clusters>(clusterJobs, 'region', region, 'screen', abort.signal),
              why => ({ kind: 'crew', message: 'Could not make cluster light. ' + String(why) } as const)
            ).then(result => {
              if (abort.signal.aborted) return;
              waiting.delete(region.wideMpc);
              clusters.set(key, result.ok ? result.value : result);
              changed = true;
              host.wake();
            }), 'Primordial cluster light');
          }
        }
      }
    }
    const context: PrimordialContext = { seed, how, moment: request.time, view, address: request.address || undefined,
      deepFieldMean, clusters: light?.halos, clusterRedshift: light?.redshift };
    return { context, eyeMpc };
  }

  const ensureMean = (seed: number) => {
    if (meanSeed === seed && (deepFieldMean || meanFault)) return;
    if (loadingMean) return;
    const jobs = host.jobs?.();
    if (!jobs) return;
    loadingMean = true;
    meanSeed = seed;
    heard(
      attemptAsync(
        () => jobs.request<Float32Array>(clusterJobs, 'mean', seed, 'screen'),
        why => ({ kind: 'not-loaded', face: 'deep-field', why: String(why) } as const),
      ).then(loaded => {
        loadingMean = false;
        if (loaded.ok) deepFieldMean = loaded.value;
        else meanFault = loaded.error.why;
        changed = true;
        host.wake();
      }),
      'Primordial deep field background',
    );
  };

  return {
    roots: ['primordial'],
    get late() {
      const out = [...late];
      if (loadingMean) out.push('primordial/deep-field-ebl');
      if (!earlyReady()) out.push('primordial/early-tables');
      return out;
    },
    get faults() { return meanFault ? [...faults, meanFault] : faults; },
    news: () => changed,
    about: key => info.get(key),
    begin(request) {
      changed = false;
      faults.length = 0;
      info.clear();
      late.clear();
      earlyReady(() => { changed = true; host.wake(); });
      if (request.debug.system === 'primordial/deep-field') {
        ensureMean(request.seed ?? host.seed);
      }
    },
    levels({ request }): Readonly<Record<string, WorldLevel<Cell>>> {
      const frame = universeFrameOf(request);
      const wall = firstLightAt(request.time, host.how);
      if (!wall.ok) {
        faults.push(wall.error.kind);
        return {};
      }
      const { context, eyeMpc } = contextAt(request, frame, request.debug.system);
      const distMpc = Math.hypot(eyeMpc[0], eyeMpc[1], eyeMpc[2]);
      const waypoint = waypointAtDistance(distMpc, host.how);
      info.set('primordial', {
        seed: context.seed,
        moment: String(request.time),
        waypoint,
        firstLight: wall.value ?? { phase: 'before-first-light' },
      });

      const level: WorldLevel<Cell> = {
        here: () => [{ address: 'primordial' }],
        size: () => ({ distanceM: 1, radiusM: Number.MAX_SAFE_INTEGER, errorM: 0 }),
        children: () => [],
        flat(_item, _eye, out) {
          const spaceIndex = out.space(frame);
          const space = out.spaces[spaceIndex] as PrimordialSpace;
          space.primordial = context;
        },
      };
      return { primordial: level };
    },
    drawView(out: FlatScene, view: string, request: BareRequest) {
      const frame = universeFrameOf(request);
      const spaceIndex = out.space(frame);
      const space = out.spaces[spaceIndex] as PrimordialSpace;
      space.primordial = contextAt(request, frame, `primordial/${view}`).context;
    },
  };
}
