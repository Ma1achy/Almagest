import { cancelled, noteFault } from '../../../../../core/workers/spawn';
import { existingWork, hasWorkers, work } from '../../../../run/jobs/index';
import type { Jobs } from '../../../../run/jobs/queue';
import { kerr, SPACES, STUDIES, type SpaceView } from '../../../../simulate/light/lens/metric';
import type { Vector3 } from '../../../../simulate/light/lens/path';
import type { Bent } from '../../../../simulate/light/lens/scene';
import { spacePixels } from './pixels';
import { spaceMapPlan, type SpaceBandAsk, type SpaceBandMade } from './work';

export interface SpaceNet { key: string; width: number; height: number; step: number; rays: Float32Array<ArrayBuffer> }
interface Picture { right: Vector3; up: Vector3; fwd: Vector3; width: number; height: number; pixel: number }
const STEPS = [16, 4, 1], ROWS = 24;

export const spaceViewOf = (b: Extract<Bent, { kind: 'space' }>): SpaceView => {
  const e = b.beside; if (e) return { space: kerr(e.spin, e.stand === 'fall' ? -1 : 1), r: b.r, above: b.above, stand: e.stand, rate: 1 / (b.r ** 1.5 + e.spin) };
  const t = STUDIES.find(x => x.id === b.id); if (t) return { space: t.space, r: b.r, above: b.above, ...t.view };
  const s = SPACES.find(x => x.id === b.id) ?? SPACES[0]!; return { space: b.fall && s.space.kind === 0 ? { ...s.space, p: s.space.p.map((v, i) => i === 1 ? -1 : v) } : s.space, disc: b.fall ? undefined : s.disc, r: b.r, above: b.above, stand: b.fall ? 'fall' : 'rest' };
};

export function netWays(p: Picture, step: number, from: number, rows: number): Float64Array<ArrayBuffer> {
  const w = Math.ceil(p.width / step), out = new Float64Array(3 * w * rows);
  for (let j = 0; j < rows; j++) for (let i = 0; i < w; i++) { const x = ((i + .5) * step - p.width / 2) * p.pixel, y = (p.height / 2 - (from + j + .5) * step) * p.pixel, d = [0, 1, 2].map(k => p.fwd[k]! + x * p.right[k]! + y * p.up[k]!), l = Math.hypot(...d); for (let k = 0; k < 3; k++) out[3 * (j * w + i) + k] = d[k]! / l; }
  return out;
}

export class SpaceMap {
  private key = '';
  private net: SpaceNet | null = null;
  private next: { net: SpaceNet; left: number } | null = null;
  private asked: { view: SpaceView; picture: Picture } | null = null;
  private stage = 0;
  private cancel?: AbortController;

  constructor(
    private readonly ready: () => void,
    private readonly jobsOf: () => Pick<Jobs, 'request'> | undefined = () => hasWorkers() ? existingWork() ?? work() : undefined,
  ) {}

  get busy() { return !!this.next; }

  at(b: Extract<Bent, { kind: 'space' }>, p: Picture): SpaceNet | null {
    const key = JSON.stringify([b.id, b.r, b.above, !!b.fall, b.beside, p]);
    if (key !== this.key) {
      this.cancel?.abort();
      this.key = key;
      this.asked = { view: spaceViewOf(b), picture: p };
      this.stage = 0;
      this.begin();
    }
    return this.net;
  }

  private begin(): void {
    const step = STEPS[this.stage]!;
    const { picture: p, view } = this.asked!, viewed = JSON.stringify([view, p]);
    const width = Math.ceil(p.width / step), height = Math.ceil(p.height / step);
    const net: SpaceNet = { key: `${this.key} ${step}`, width, height, step, rays: new Float32Array(8 * width * height) };
    this.next = { left: height, net };
    this.cancel?.abort();
    const cancel = this.cancel = new AbortController();
    const jobs = this.jobsOf();
    for (let row = 0; row < height; row += ROWS) {
      const rows = Math.min(ROWS, height - row);
      const ways = netWays(p, step, row, rows);
      const workBand = jobs
        ? jobs.request<SpaceBandMade>(spaceMapPlan, 'band', { of: `${viewed}/${step}/${row}`, view, ways } satisfies SpaceBandAsk, 'screen', cancel.signal)
        : Promise.resolve().then(() => ({ rays: cancel.signal.aborted ? null : spacePixels(view, ways) }));
      workBand.then(
        ({ rays }) => {
          if (cancel.signal.aborted || this.next?.net.key !== net.key) return;
          if (rays) net.rays.set(rays, 8 * row * net.width);
          this.next.left -= rows;
          if (this.next.left <= 0) {
            this.net = net;
            this.next = null;
            if (++this.stage < STEPS.length) this.begin();
            this.ready();
          }
        },
        (error: unknown) => {
          if (cancel.signal.aborted || cancelled(error)) return;
          if (this.next?.net.key === net.key) this.next = null;
          noteFault('Space-time map could not be made', String(error));
        },
      );
    }
  }

  destroy(): void {
    this.cancel?.abort();
    this.cancel = undefined;
    this.next = null;
  }
}
