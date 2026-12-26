import { cameraFocalPx, type CameraState, type FlightFrames } from '../core/camera';
import { KINDS } from '../kinds/index';
import type { BodyScene } from './body/scene';
import { inPixels, pick, wanted } from './choose';
import { workerCrew } from './crew';
import { levelColour } from './flat-cells';
import { FlatScene, Shape } from './flat-scene';
import { FramesNow, seen, type Seen } from './items';
import { Jobs } from './jobs';
import type { Cell, Item } from './kind';
import { placing, settingsOf } from './place';
import { nearGrounds } from './surface/near-grounds';
import { Things, type Chosen } from './things';

export interface FlatItems {
  override: Chosen | null;
  entries: { cell: Cell; kind: string; item: Item<unknown, unknown> }[];
}

export class FlatThings {
  private things = new Things();
  private readonly places = placing(KINDS);
  private readonly jobs = new Jobs(workerCrew(() => new Worker(new URL('../kinds/worker.ts', import.meta.url), { type: 'module' })));
  constructor(wake: () => void) { this.jobs.onDone(wake); }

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

  get late() { return !this.things.placer.idle; }

  draw(out: FlatScene, camera: CameraState, frames: FlightFrames, scene: BodyScene | null) {
    const { things, jobs } = this;
    things.follow(KINDS, scene);
    if (!scene || things.none) return 0;
    const now = new FramesNow(camera, frames, scene.time), focal = cameraFocalPx(camera);
    const { on, grounds } = nearGrounds(scene, now, frames, KINDS, things.chosen, () => jobs);
    things.placer.update(on, grounds, k => settingsOf(k, things.chosen[k.with ?? k.id]), () => jobs, this.places);
    const candidates: Seen[] = [];
    for (const entry of things.index.all()) {
      const item = seen(entry, now);
      if (item) candidates.push(item);
    }
    const { items } = pick(candidates, camera, focal);
    for (const { entry, offset, distM } of items) {
      const { kind, item } = entry;
      const level = wanted(kind.levels, item.data, inPixels(distM, focal, 1));
      const frame = out.space(now.frame(item.place.frame)!);
      out.mark(frame, ...offset, levelColour(level, 0, kind.levels.length - 1), 4, 2, Shape.diamond);
    }
    return items.length;
  }
}
