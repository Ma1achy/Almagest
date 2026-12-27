import { cameraFocalPx, type CameraState, type FlightFrames } from '../../core/camera/state';
import { WORLD_KINDS } from '../../kinds/world';
import type { BodyScene } from '../../engine/worlds/scene';
import { pick } from '../../engine/level/choose';
import type { Jobs } from '../../engine/jobs';
import { levelColour } from '../../engine/debug-picture/cells';
import { FlatScene, Shape } from '../../engine/debug-picture/scene';
import { FramesNow, seen, type Seen } from '../../engine/things/items';
import type { Cell, WorldLevel } from '../../engine/world-level';
import type { AnyKind, Cell as GroundCell } from '../../engine/kind';
import { placing, settingsOf } from '../../engine/place';
import { nearGrounds } from '../../engine/surface/level/near-grounds';
import type { Vec3 } from '../../core/camera/frames';
import { MARK_PX, Skeletons, type Plant } from '../skeletons';
import { Things } from '../../engine/things';
import type { BareRequest, EyeThen, FlatItems } from '../../engine/choice';
import type { ByKind, OpenWorld, WorldAsk } from '../../engine/open-world';
import type { NearGround } from '../../engine/place';

const PIN_PX = 5, STAND_IN = 0xff8a8a8a;

export class FlatThings implements OpenWorld {
  readonly roots = ['things'];
  private readonly things = new Things();
  /** What was put by hand, as the page sent it last. */
  private hand = new Map<string, { cell: GroundCell; kind: AnyKind; text: string }>();
  private readonly places = placing(WORLD_KINDS);
  private batch = false;
  readonly skeletons: Skeletons;
  private ahead?: { eyes?: readonly EyeThen[]; grounds: NearGround[] };
  constructor(private readonly jobs: Jobs, wake: () => void) {
    this.skeletons = new Skeletons(WORLD_KINDS, jobs);
    jobs.onDone(() => { if (!this.batch || !jobs.active) wake(); });
    this.things.placer.tallies = true;
  }

  /** Only what differs from the last time is taken away or put: all else stays as it stands. */
  set({ override, entries }: FlatItems) {
    const { things } = this;
    if (JSON.stringify(override) !== JSON.stringify(things.override)) things.chosen = override;
    const byCell = new Map<string, typeof entries>();
    for (const e of entries) {
      const key = JSON.stringify([e.kind, e.cell]);
      if (!byCell.has(key)) byCell.set(key, []);
      byCell.get(key)!.push(e);
    }
    const hand: FlatThings['hand'] = new Map();
    for (const [key, list] of byCell) {
      const { cell, kind } = list[0]!, found = WORLD_KINDS.find(k => k.id === kind);
      if (!found) continue;
      const items = list.map(e => e.item), text = JSON.stringify(items);
      if (this.hand.get(key)?.text !== text) things.put(cell, found, items);
      hand.set(key, { cell, kind: found, text });
    }
    for (const [key, { cell, kind }] of this.hand) if (!hand.has(key)) { things.drop(cell, kind); things.placer.forget(cell, kind); }
    this.hand = hand;
  }

  begin({ items }: BareRequest) { if (items) this.set(items); }
  levels({ request, camera, bodies, shot }: WorldAsk) {
    return { things: this.level(bodies, camera, request.ahead, !shot || shot.things, shot?.byKind) };
  }

  about(key: string) {
    for (const { key: own, kind, cell, item } of this.things.index.all()) if (own === key)
      return { kind: kind.id, cell, heightM: kind.heightM?.(item.data), record: item.data };
  }

  get faults() { return this.jobs.faults; }
  count = 0;

  /** All things of the system at once: which of them are drawn, and how fine, engine/level/choose.ts says. `shown`: else they are placed and not drawn. */
  level(scene: BodyScene | null, camera: CameraState, ahead: readonly EyeThen[] | undefined, shown: boolean, byKind?: ByKind): WorldLevel<Cell> {
    this.count = 0;
    return {
      here: (_, eye) => scene ? [{ address: `${eye.address}/${scene.frame.id}/things` }] : [],
      size: () => ({ distanceM: 0, radiusM: 0, errorM: 0 }),
      children: () => [],
      flat: ({ address }, { frames }, out) => {
        this.batch = !!byKind;
        const now = scene && this.place(scene, camera, frames, ahead);
        if (!now || !shown) return;
        this.count = this.draw(out, camera, now, byKind ?? new Map());
        return [...Array.from({ length: this.things.placer.missing }, (_, i) => `${address}/cell ${i + 1}`), ...Array.from({ length: this.skeletons.missing }, (_, i) => `${address}/plant ${i + 1}`)];
      },
    };
  }

  /** Asks for what stands round the eye, and round where it will be. */
  private place(scene: BodyScene, camera: CameraState, frames: FlightFrames, eyes?: readonly EyeThen[]) {
    const { things, jobs } = this;
    things.follow(WORLD_KINDS, scene);
    if (things.none) return;
    const now = new FramesNow(camera, frames, scene.time);
    const { on, grounds } = nearGrounds(scene, now, frames, WORLD_KINDS, things.chosen, () => jobs);
    if (this.ahead?.eyes !== eyes) this.ahead = { eyes, grounds: (eyes ?? []).flatMap(({ bodies, camera, frames }) => bodies ?
      nearGrounds(bodies, new FramesNow(camera, frames, bodies.time), frames, WORLD_KINDS, things.chosen, () => jobs).grounds : []) };
    things.placer.update(on, grounds, k => settingsOf(k, things.chosen[k.with ?? k.id]), () => jobs, this.places, undefined, cameraFocalPx(camera), this.ahead?.grounds);
    return now;
  }

  private draw(out: FlatScene, camera: CameraState, now: FramesNow, byKind: ByKind) {
    const { things } = this, focal = cameraFocalPx(camera);
    const candidates: Seen[] = [];
    for (const entry of things.index.all()) {
      const item = seen(entry, now);
      if (item) candidates.push(item);
    }
    const { items } = pick(candidates, camera, focal);
    const plants: Plant[] = [], marks = new Map<Plant, () => void>();
    let count = 0;
    for (const { entry, offset, at, axes, own } of items) {
      const { kind, item } = entry;
      const frame = out.space(now.frame(item.place.frame)!);
      out.by = entry.key;
      const row = byKind.get(kind.id) ?? { count: 0, colour: levelColour(WORLD_KINDS.indexOf(kind), 0, WORLD_KINDS.length - 1) };
      const metres = now.in(item.place.frame)!.metres;
      const pin = (at0: Vec3, piece?: object) => {
        const [x, y, z] = at0, delta = (basis: Seen['own'], i: number) => x*basis[0][i]! + y*basis[1][i]! + z*basis[2][i]!;
        const depthM = -at[2] - delta(axes, 2), heightM = kind.heightM?.(item.data, piece) ?? 0;
        if (depthM <= 0) return;
        const pxPerM = focal / depthM, besidePx = Math.abs(at[0] + delta(axes, 0)) * pxPerM - camera.width / 2, overPx = Math.abs(at[1] + delta(axes, 1)) * pxPerM - camera.height / 2;
        const heightPx = heightM * pxPerM, outPx = Math.max(besidePx, overPx), inPicture = outPx <= 0;
        if (inPicture) { row.count++; count++; }
        const grown = heightPx >= MARK_PX && outPx < heightPx && kind.grows?.of(item.data, piece);
        if (grown) {
          const plant = { ...grown, by: entry.key, kind, at: at0, heightM, pxPerM, frame, offset, axes: own, metres };
          plants.push(plant);
          if (inPicture) marks.set(plant, () => mark(at0, heightM, heightPx));
        } else if (inPicture) mark(at0, heightM, heightPx);
      };
      const mark = ([x, y, z]: Vec3, heightM: number, heightPx: number) => {
        out.by = entry.key;
        const position = (i: number) => offset[i]! + (x*own[0][i]! + y*own[1][i]! + z*own[2][i]!) / metres;
        out.mark(frame, position(0), position(1), position(2), row.colour, PIN_PX, 2, Shape.pin);
        // Its own height, where that is more than the pin's.
        if (heightPx > PIN_PX) {
          const top = (i: number) => position(i) + own[2]![i]! * heightM / metres;
          out.line(frame, [position(0), position(1), position(2)], [top(0), top(1), top(2)], row.colour);
        }
      };
      if (item.pieces && kind.piece?.row.fixed?.at === 'vec3f') {
        for (const piece of item.pieces) {
          pin(kind.piece.values(piece).at as Vec3, piece);
        }
      } else pin([0, 0, 0]);
      if (row.count) byKind.set(kind.id, row);
    }
    for (const plant of this.skeletons.draw(out, plants)) marks.get(plant)?.();
    out.by = '';
    this.standIns(out, camera, now, byKind);
    return count;
  }

  private standIns(out: FlatScene, camera: CameraState, now: FramesNow, byKind: ByKind) {
    const focal = cameraFocalPx(camera);
    for (const { kind, cell, tally } of this.things.placer.standIns()) {
      const f = now.in(cell.frame), layer = kind.place!.layers[cell.layer ?? 0]!;
      if (!f) continue;
      const rel = tally.at.map((x, i) => x - f.eye[i]! * f.metres), distanceM = Math.hypot(...rel);
      if (distanceM > layer.reachM || distanceM < (layer.fromM ?? 0)) continue;
      const [x, y, depth] = f.axes.map(a => a[0] * rel[0]! + a[1] * rel[1]! + a[2] * rel[2]!) as Vec3, pxPerM = focal / -depth;
      if (!(-depth > 0) || Math.abs(x * pxPerM) > camera.width / 2 || Math.abs(y * pxPerM) > camera.height / 2) continue;
      const name = `${kind.id}, not made yet, mostly ${tally.what}`, row = byKind.get(name) ?? { count: 0, colour: STAND_IN };
      row.count += Math.round(tally.count);
      byKind.set(name, row);
      const frame = out.space(now.frame(cell.frame)!), up = 1 + tally.tallM / Math.hypot(...tally.at), [a, b, c] = tally.at.map(v => v / f.metres) as Vec3;
      out.mark(frame, a, b, c, STAND_IN, PIN_PX, 2, Shape.cross);
      out.line(frame, [a, b, c], [a * up, b * up, c * up], STAND_IN);
    }
  }
}
