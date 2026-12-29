import { convert, PC_PER_AU, type Frame } from '../../core/physics/frames/coordinates';
import { FlatStars } from '../../engine/render/debug-picture/stars';
import type { BareRequest } from '../../engine/render/frame/choice';
import type { Eye } from '../../engine/render/level/world';
import type { StarHome } from '../../engine/render/star-life/level';
import { systemReachM } from '../../engine/simulate/worlds/system/reach';
import { systemFrames } from '../../engine/simulate/worlds/scene';
import { RADIATIVE_SPLAT_3D_FLOATS as stride } from '../../makers/cosmos/galaxy/types';
import { galaxySeed } from '../../universe/address';
import { withLife, type Common } from '../../universe/common';
import type { StarSystem } from '../../universe/systems/record';
import { lawsAt, nowIn } from '../../universe/time/now';
import { addressOf } from '../galaxy/scene';
import { held, starOf } from '../galaxy/star';
import { SystemCharts } from '../map/charts';
import { placed, systemFrame } from '../star-systems/scene';
import { seedSystem } from '../star-systems/system';

interface Local {
  eta: number;
  frame: Frame;
  record: StarSystem;
  charts: SystemCharts;
  field: FlatStars;
}

// source: systemFrame in star-systems/scene, the inner 200 AU of every system
const INNER_PC = 200 * PC_PER_AU;

export class NearbySystems {
  private previous = new Map<string, Local>();
  private current = new Map<string, Local>();
  private request!: BareRequest;

  constructor(private readonly seed: number, private readonly how: Common) {}

  begin(request: BareRequest) {
    this.request = request;
    this.previous = this.current;
    this.current = new Map();
  }

  *in({ galaxy }: StarHome, eye: Eye, known: ReadonlyMap<string, unknown> | undefined, dynamicCount: number) {
    const field = galaxy.stars;
    if (!(field instanceof FlatStars)) return;
    const parent = galaxy.frame, [x, y, z] = convert(eye.at, parent).offset;
    const limit = INNER_PC * eye.focalPx / parent.unitPc;
    const seed = galaxySeed(this.seed, addressOf(galaxy.address));
    const now = nowIn(this.how, eye.time), how = lawsAt(this.how, now);
    for (const block of [field.base.baseStars, field.dynamic.subarray(0, dynamicCount * stride)]) {
      const words = new Uint32Array(block.buffer, block.byteOffset, block.length);
      for (let i = 0; i < block.length; i += stride) {
        const dx = block[i]! - x, dy = block[i + 1]! - y, dz = block[i + 2]! - z;
        if (dx * dx + dy * dy + dz * dz > limit * limit) continue;
        const point = held(block, words, i);
        if (!point.light) continue;
        const star = starOf(seed, field.data.structureCtx, point);
        const key = [galaxy.address, ...star.in].join('/');
        if (this.current.has(key)) continue;
        let local = this.previous.get(key);
        if (local?.field !== field || local.eta !== now.eta) {
          const record = withLife(seedSystem({ ...star, mass: 1, star: true }, how), how);
          const frame = systemFrame(record, parent, star.at);
          local = { record, frame, field, eta: now.eta, charts: new SystemCharts() };
        }
        this.current.set(key, local);
        const { frame, record, charts } = local;
        if (known?.has(frame.id) || systemReachM(record) * eye.focalPx <= Math.hypot(...convert(eye.at, frame).offset)) continue;
        charts.begin({ ...this.request, systemRecords: new Map([[frame.id, record]]) });
        yield { charts, eye: { ...eye, frames: { scene: eye.frames.scene, known: [frame] } } };
      }
    }
  }

  place(record: StarSystem, frame: Frame, eye: Eye) {
    const scene = placed(record, frame, eye.time, convert(eye.at, frame).offset, record.bodies.length, undefined,
      { focalPx: eye.focalPx, before: [] });
    return { scene, frames: { scene: eye.frames.scene, known: systemFrames(scene).known } };
  }
}
