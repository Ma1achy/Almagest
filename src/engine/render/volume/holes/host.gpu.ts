import { len } from '../../../../core/math/vec';
import { succeeded } from '../../../../core/result';
import { heard, noteFault } from '../../../../core/workers/spawn';
import type { FlatFrame, Host } from '../../frame/hosts';
import type { Lease } from '../../gpu/lease.gpu';
import type { FlatView } from '../../debug-picture/view';
import { inWatts, type Channels } from '../../picture/bands';
import type { LightScene } from '../../picture/contract';
import { layOver } from '../../picture/layer';
import { sight } from '../../picture/projection';
import { lensPoints } from '../../light/lens/points';
import type { Answer } from '../../../../universe/address/faces';
import { eyeOf, type EyeOfHole } from './eye';
import { Marcher, type Seen } from './march.gpu';
import type { HoleSpace, SeenHole } from './seen';

// source: OURS, two holes of one picture, the widest first: the pictures of each are tens of megabytes.
const MOST_HOLES = 2;

const checksum = (rows: Float32Array) => new Uint32Array(rows.buffer, rows.byteOffset, rows.length).reduce((sum, word) => Math.imul(sum ^ word, 16777619) >>> 0, 2166136261);

interface Held { key: string; seen: Seen | null; marching?: string }

export class HoleHost implements Host<FlatFrame> {
  readonly name = 'lens';
  readonly needs = ['scene', 'points'] as const;
  readonly reusable = true;
  readonly chipMs = null;
  readonly bytes = 0;
  arrived = 0;
  private readonly held = new Map<string, Held>();
  private wake?: () => void;
  private gone = false;
  private readonly marcher: Marcher;
  constructor(device: GPUDevice) { this.marcher = new Marcher(device); }

  get waiting() { return [...this.held.values()].some(row => !!row.marching); }

  prepare(frame: FlatFrame) {
    this.wake = frame.wake;
    return false;
  }
  draw() { return false; }

  giveLight(frame: FlatFrame, out: LightScene, channels: Channels, view?: FlatView): Answer<void> {
    if (!view) return succeeded(undefined);
    const here: { hole: SeenHole; from: EyeOfHole }[] = [];
    for (const [i, space] of (frame.scene.spaces as HoleSpace[]).entries()) {
      for (const hole of space.holes ?? []) here.push({ hole, from: eyeOf(hole, sight(view, i), space.frame) });
    }
    here.sort((a, b) => b.hole.gravityRadiusM / len(b.from.centreM) - a.hole.gravityRadiusM / len(a.from.centreM));
    const shown = here.slice(0, MOST_HOLES);
    for (const address of this.held.keys()) if (!shown.some(row => row.hole.address === address)) this.held.delete(address);
    for (const { hole, from } of shown) {
      const key = JSON.stringify([from, hole.hottestK, hole.rows.length, checksum(hole.rows), channels.bands, out.view]);
      let row = this.held.get(hole.address);
      if (!row) this.held.set(hole.address, row = { key: '', seen: null });
      if (row.key !== key) {
        if (!row.marching) this.march(row, key, hole, from, channels, out);
        continue;
      }
      if (row.seen) this.lay(out, hole, from, row.seen, channels);
    }
    return succeeded(undefined);
  }

  private march(row: Held, key: string, hole: SeenHole, from: EyeOfHole, channels: Channels, out: LightScene) {
    row.marching = key;
    heard(this.marcher.march(hole, from, channels.bands, out.view).then(result => {
      delete row.marching;
      if (this.gone) return;
      row.key = key;
      row.seen = result.ok ? result.value : null;
      if (!result.ok) noteFault(result.error.message);
      this.arrived++;
      this.wake?.();
    }), 'The disc of ' + hole.address);
  }

  private lay(out: LightScene, hole: SeenHole, from: EyeOfHole, seen: Seen, channels: Channels) {
    const { window, wide, high, nmgySr, through } = seen;
    const watts = new Float32Array(nmgySr.length);
    for (let i = 0; i < nmgySr.length; i += 3) watts.set(inWatts(channels, [nmgySr[i]!, nmgySr[i + 1]!, nmgySr[i + 2]!]), i);
    out.points.splice(0, out.points.length, ...lensPoints(out.points, from.centreM, seen.rays));
    layOver(out, { emitterId: out.emitterId(hole.address), bounds: { left: window.x, top: window.y, right: window.x + window.w, bottom: window.y + window.h },
      wide, high, radianceWm2Sr: watts, transmission: through, depthM: seen.distanceRg * hole.gravityRadiusM });
  }

  destroy() {
    this.gone = true;
    this.held.clear();
    this.marcher.destroy();
  }
}

export async function openHoles({ device }: Lease): Promise<Host<FlatFrame>> {
  return new HoleHost(device);
}
