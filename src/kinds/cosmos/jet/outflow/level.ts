import type { Vector3 } from '../../../../core/math/vec';
import { parsecM } from '../../../../core/physics/constants';
import { convert, type Frame } from '../../../../core/physics/frames/coordinates';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { heard } from '../../../../core/workers/spawn';
import type { WorldHost } from '../../../../engine/render/level/open-world';
import type { SystemStar } from '../../../../engine/render/level/system';
import type { Cell, WorldLevel } from '../../../../engine/render/level/world';
import type { Outflow, Sphere } from '../../../../engine/simulate/worlds/scene';
import { steadyBlocks } from '../../../../engine/render/picture/steady-blocks';
import type { VolumeBlock } from '../../../../engine/render/picture/volume-store';
import type { Moment } from '../../../../universe/time/clock';
import type { StoredFlowName } from '../../../../makers/cosmos/jets/stored-flow';
import type { FlowBricks } from './bricks';
import type { FlowSpace } from './part';
import { flowRows } from './rows';
import { flowLaid } from './work';

export const OUTFLOW_LEVEL = 'jets/outflow';
// source: OURS, shorter than this a flow is less than the light of a point
const LEAST_PX = 2;

interface OutflowCell extends Cell { readonly flow: Outflow; readonly star: Sphere; readonly system: Frame; readonly distanceM: number; readonly moment: Moment }

export class Outflows {
  private readonly bricks: Partial<Record<StoredFlowName, FlowBricks & { readonly block: VolumeBlock }>> = {};
  private readonly coming = new Set<StoredFlowName>();
  private missing = false;
  private fault?: string;
  private fresh = false;
  private readonly steady = steadyBlocks();

  constructor(private readonly host: WorldHost) {}

  begin(): void { this.fresh = false; this.missing = false; }
  get news(): boolean { return this.fresh; }
  get late(): string[] { return this.missing && !this.fault ? ['the flow of a young star'] : []; }
  get faults(): string[] { return this.fault ? [this.fault] : []; }

  private fetch(name: StoredFlowName): void {
    if (this.coming.has(name) || this.fault) return;
    this.coming.add(name);
    heard(flowLaid(name).then(made => {
      if (made.ok) this.bricks[name] = { ...made.value, block: { key: 'flow/' + name, revision: 1, data: made.value.data } };
      else this.fault = 'The flow of a young star: ' + ('says' in made.error ? made.error.says : made.error.message);
      this.coming.delete(name);
      this.fresh = true;
      this.host.wake();
    }), 'The flow of a young star');
  }

  level(bands: Bands): WorldLevel<OutflowCell, SystemStar> {
    return {
      *here(parent, eye) {
        const made = 'materialize' in parent ? parent.materialize() : undefined;
        if (!made) return;
        const { frame, spheres, time: moment } = made.scene;
        for (const star of spheres) {
          if (!star.outflow) continue;
          const unitM = frame.unitPc * parsecM, at = convert(eye.at, frame).offset, distanceM = unitM * Math.hypot(...star.position.map((x, i) => x / unitM - at[i]!));
          for (const flow of [star.outflow, ...star.outflow.root ? [{ ...star.outflow, ...star.outflow.root }] : []])
            if (flow.lengthUnit * flow.unitM * eye.focalPx >= LEAST_PX * distanceM) yield { address: [parent.address, star.id, flow.piece].join('/'), flow, star, system: frame, distanceM, moment };
        }
      },
      size: ({ flow, distanceM }) => ({ distanceM, radiusM: flow.lengthUnit * flow.unitM / 2, errorM: 0 }),
      children: () => [],
      flat: ({ address, flow, star, system, moment }, _eye, out) => {
        const bricks = this.bricks[flow.piece];
        if (!bricks) { this.missing = true; this.fetch(flow.piece); return; }
        const space = out.spaces[out.space(system)]! as FlowSpace, frameM = system.unitPc * parsecM, centre = star.position.map(x => x / frameM) as Vector3;
        out.volumes.hold(bricks.block);
        const { data, points, light } = flowRows(flow, bricks, bricks.block, centre, flow.unitM, bands, moment);
        (space.outflows ??= []).push({ address, centre, halfUnits: flow.lengthUnit * flow.unitM / 2 / frameM * Math.hypot(1, 1 / 3), rows: { ...this.steady(address + '/rows', data), points, light } });
      },
    };
  }
}
