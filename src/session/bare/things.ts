import { cameraFocalPx, type CameraState, type FlightFrames } from '../../core/camera';
import { KINDS } from '../../kinds/index';
import type { BodyScene } from '../../engine/body/scene';
import { inPixels, pick, wanted } from '../../engine/choose';
import { workerCrew } from '../../engine/crew';
import { levelColour } from '../../engine/flat-cells';
import { FlatScene, Shape } from '../../engine/flat-scene';
import { FramesNow, seen, type Seen } from '../../engine/items';
import type { Cell, WorldLevel } from '../../engine/world-level';
import { Jobs } from '../../engine/jobs';
import { placing, settingsOf } from '../../engine/place';
import { nearGrounds } from '../../engine/surface/near-grounds';
import { Things } from '../../engine/things';
import type { FlatItems } from '../../engine/bare-choice';

/** Whoever makes and places the things: every kind's jobs, and the ground's. */
export const kindJobs = () => new Jobs(workerCrew(() => new Worker(new URL('../../kinds/worker.ts', import.meta.url), { type: 'module' })));
export type ByKind = Map<string, { count: number; colour: number }>;

export class FlatThings {
  private things = new Things();
  private readonly places = placing(KINDS);
  private batch = false;
  constructor(private readonly jobs: Jobs, wake: () => void) {
    jobs.onDone(() => { if (!this.batch || !jobs.pending) wake(); });
  }

  set({ override, entries }: FlatItems) {
    const things = this.things = new Things();
    things.chosen = override;
    const byCell = new Map<string, typeof entries>();
    for (const e of entries) {
      const key = JSON.stringify([e.kind, e.cell]);
      if (!byCell.has(key)) byCell.set(key, []);
      byCell.get(key)!.push(e);
    }
    for (const list of byCell.values()) {
      const { cell, kind } = list[0]!, found = KINDS.find(k => k.id === kind);
      if (found) things.put(cell, found, list.map(e => e.item));
    }
  }

  get failed() { return this.jobs.count.failed; }
  count = 0;

  /** All things of the system at once: which of them are drawn, and how fine, engine/choose.ts says. `may`: whether the ground they stand on is there. */
  level(scene: BodyScene | null, camera: CameraState, may: () => boolean, byKind?: ByKind): WorldLevel<Cell> {
    this.count = 0;
    return {
      here: (_, eye) => scene ? [{ address: `${eye.address}/${scene.frame.id}/things` }] : [],
      size: () => ({ distanceM: 0, radiusM: 0, errorM: 0 }),
      children: () => [],
      flat: ({ address }, { frames }, out) => {
        if (!may()) return;
        this.count = this.draw(out, camera, frames, scene, byKind);
        return Array.from({ length: this.things.placer.missing }, (_, i) => `${address}/cell ${i + 1}`);
      },
    };
  }

  private draw(out: FlatScene, camera: CameraState, frames: FlightFrames, scene: BodyScene | null, byKind?: ByKind) {
    const { things, jobs } = this;
    this.batch = !!byKind;
    things.follow(KINDS, scene);
    if (!scene || things.none) return 0;
    const now = new FramesNow(camera, frames, scene.time), focal = cameraFocalPx(camera);
    const { on, grounds } = nearGrounds(scene, now, frames, KINDS, things.chosen, () => jobs);
    things.placer.update(on, grounds, k => settingsOf(k, things.chosen[k.with ?? k.id]), () => jobs, this.places, undefined, focal);
    const candidates: Seen[] = [];
    for (const entry of things.index.all()) {
      const item = seen(entry, now);
      if (item) candidates.push(item);
    }
    const { items } = pick(candidates, camera, focal);
    let count = 0;
    for (const { entry, offset, distM, at, axes, own } of items) {
      const { kind, item } = entry;
      const frame = out.space(now.frame(item.place.frame)!);
      if (!byKind) {
        const level = wanted(kind.levels, item.data, inPixels(distM, focal, 1));
        out.mark(frame, ...offset, levelColour(level, 0, kind.levels.length - 1), 4, 2, Shape.diamond);
        count++;
        continue;
      }
      const row = byKind.get(kind.id) ?? { count: 0, colour: levelColour(KINDS.indexOf(kind), 0, KINDS.length - 1) };
      const metres = now.in(item.place.frame)!.metres;
      const pin = (x: number, y: number, z: number) => {
        const delta = (basis: Seen['own'], i: number) => x*basis[0][i]! + y*basis[1][i]! + z*basis[2][i]!;
        const depthM = -at[2] - delta(axes, 2);
        if (depthM <= 0 || Math.abs(at[0] + delta(axes, 0))*focal > camera.width*depthM/2 ||
            Math.abs(at[1] + delta(axes, 1))*focal > camera.height*depthM/2) return;
        const position = (i: number) => offset[i]! + delta(own, i) / metres;
        out.mark(frame, position(0), position(1), position(2), row.colour, 5, 2, Shape.pin);
        row.count++;
        count++;
      };
      if (item.pieces && kind.piece?.row.fixed?.at === 'vec3f') {
        for (const piece of item.pieces) {
          const p = kind.piece.values(piece).at as readonly [number, number, number];
          pin(...p);
        }
      } else pin(0, 0, 0);
      if (row.count) byKind.set(kind.id, row);
    }
    return count;
  }
}
