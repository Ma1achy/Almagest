import { convert, UNIVERSE_CELL_PC, universeFrame, type Frame } from '../../../../core/physics/frames/coordinates';
import { attemptAsync } from '../../../../core/result';
import { heard } from '../../../../core/workers/spawn';
import { firstLightAt } from '../../../../universe/time/afterglow';
import { cameraPlace } from '../../../../engine/render/camera/flight/state';
import type { FlatScene } from '../../../../engine/render/debug-picture/scene';
import type { BareRequest } from '../../../../engine/render/frame/choice';
import type { OpenWorld, WorldHost } from '../../../../engine/render/level/open-world';
import type { Cell, WorldLevel } from '../../../../engine/render/level/world';
import { loadDeepFieldBackground } from '../background/deep-field';
import { earlyReady } from '../core';
import type { PrimordialContext, PrimordialSpace } from '../picture';
import { waypointAtDistance } from './journey';
import { held } from './map';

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

  const ensureMean = (seed: number) => {
    if (meanSeed === seed && deepFieldMean) return;
    if (loadingMean) return;
    loadingMean = true;
    meanSeed = seed;
    heard(
      attemptAsync(
        () => loadDeepFieldBackground(held(seed).sky),
        why => ({ kind: 'not-loaded', face: 'deep-field', why: String(why) } as const),
      ).then(loaded => {
        loadingMean = false;
        if (loaded.ok) {
          deepFieldMean = loaded.value;
          changed = true;
          host.wake();
        } else {
          faults.push(loaded.error.why);
        }
      }),
      'Primordial deep field background',
    );
  };

  return {
    roots: ['primordial'],
    get late() {
      const out: string[] = [];
      if (loadingMean) out.push('primordial/deep-field-ebl');
      if (!earlyReady()) out.push('primordial/early-tables');
      return out;
    },
    get faults() { return faults; },
    news: () => changed,
    about: key => info.get(key),
    begin(request) {
      changed = false;
      faults.length = 0;
      info.clear();
      earlyReady(() => { changed = true; host.wake(); });
      if (request.debug.system === 'primordial/deep-field') {
        ensureMean(request.seed ?? host.seed);
      }
    },
    levels({ request, camera }): Readonly<Record<string, WorldLevel<Cell>>> {
      const view = request.debug.system;
      const seed = request.seed ?? host.seed;
      const frame = universeFrameOf(request);
      const wall = firstLightAt(request.time, host.how);
      if (!wall.ok) {
        faults.push(wall.error.kind);
        return {};
      }
      const place = convert(cameraPlace(camera, request.frames), frame);
      const cellMpc = (frame.cellSize * frame.unitPc) / UNIVERSE_CELL_PC;
      const unitMpc = frame.unitPc / UNIVERSE_CELL_PC;
      const eyeMpc: [number, number, number] = [
        place.cell[0] * cellMpc + place.offset[0] * unitMpc,
        place.cell[1] * cellMpc + place.offset[1] * unitMpc,
        place.cell[2] * cellMpc + place.offset[2] * unitMpc,
      ];
      const distMpc = Math.hypot(eyeMpc[0], eyeMpc[1], eyeMpc[2]);
      const waypoint = waypointAtDistance(distMpc, host.how);
      const context: PrimordialContext = {
        seed,
        how: host.how,
        moment: request.time,
        view: view ?? undefined,
        address: request.address || undefined,
        deepFieldMean,
      };
      info.set('primordial', {
        seed,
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
      const seed = request.seed ?? host.seed;
      const frame = universeFrameOf(request);
      const spaceIndex = out.space(frame);
      const space = out.spaces[spaceIndex] as PrimordialSpace;
      space.primordial = {
        seed,
        how: host.how,
        moment: request.time,
        view: `primordial/${view}`,
        address: request.address || undefined,
        deepFieldMean,
      };
    },
  };
}
