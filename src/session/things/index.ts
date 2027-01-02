import { cameraFocalPx, type CameraState } from '../../engine/render/camera/flight/state';
import { type FlightFrames } from '../../core/physics/frames/flight';
import { sourceOfKind, WORLD_KINDS } from '../../kinds/shared/registry/world';
import type { BodyScene } from '../../engine/simulate/worlds/scene';
import { pick } from '../../engine/run/level/choose';
import type { Jobs } from '../../engine/run/jobs/queue';
import { levelColour } from '../../engine/render/debug-picture/cells';
import { FlatScene, Shape } from '../../engine/render/debug-picture/scene';
import { FramesNow } from '../../engine/render/camera/flight/frames-now';
import { seen, type Seen } from '../../engine/run/things/items';
import type { Cell, WorldLevel } from '../../engine/render/level/world';
import type { AnyKind, Cell as GroundCell } from '../../engine/run/things/kind';
import { placing, settingsOf } from '../../engine/run/things/place';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import { MARK_PX, Skeletons, type Plant } from '../skeletons';
import { Things, type Chosen } from '../../engine/run/things';
import type { BareRequest, EyeThen, FlatItems } from '../../engine/render/frame/choice';
import { profileMs } from '../../core/tape/profile';
import type { ByKind, OpenWorld, RoomMove, WorldAsk } from '../../engine/render/level/open-world';
import { groundsInView, type SeenGrounds } from './placement-view';
import type { Side } from '../../engine/run/level/gives-way';
import { SolidGather } from '../../engine/render/things/gather';
import { ROOM_BYTES } from '../../engine/render/things/scene';
import { visibleBands } from '../../engine/render/matter/surface/answers';
import { failed, succeeded, type Result } from '../../core/result';

const MOVES_KEPT = 128, PIN_PX = 5, STAND_IN = 0xff8a8a8a;
const FOOT: Vec3 = [0, 0, 0], TOP: Vec3 = [0, 0, 0];

type UnknownKind = { kind: 'unknown-kind'; id: string };
function itemKind(id: string): Result<AnyKind, UnknownKind> {
  const found = WORLD_KINDS.find(kind => kind.id === id);
  return found ? succeeded(found) : failed({ kind: 'unknown-kind', id });
}

function along([x, y, z]: Vec3, { axes }: Seen, i: number) { return x || y || z ? x * axes[0][i]! + y * axes[1][i]! + z * axes[2][i]! : 0; }

function markAt(out: FlatScene, frame: number, [x, y, z]: Readonly<Vec3>, offset: Readonly<Vec3>, own: readonly Readonly<Vec3>[], metres: number, heightM: number, heightPx: number, colour: number) {
  const [a, b, c] = own as [Vec3, Vec3, Vec3];
  for (let i = 0; i < 3; i++) FOOT[i] = offset[i]! + (x * a[i]! + y * b[i]! + z * c[i]!) / metres;
  out.mark(frame, FOOT[0], FOOT[1], FOOT[2], colour, PIN_PX, 2, Shape.pin);
  if (heightPx <= PIN_PX) return;
  for (let i = 0; i < 3; i++) TOP[i] = FOOT[i]! + c[i]! * heightM / metres;
  out.line(frame, FOOT, TOP, colour);
}

// source: OURS, a piece of the worker that makes the pictures ends within 8 ms, and the last cells begun may take two of them
const SHARE_MS = 6;

export class FlatThings implements OpenWorld {
  readonly roots = ['things'];
  private readonly things = new Things();
  private itemFaults = new Map<string, UnknownKind>();
  private hand = new Map<string, { cell: GroundCell; kind: AnyKind; text: string }>();
  private readonly places = placing(WORLD_KINDS);
  private batch = false;
  readonly skeletons: Skeletons;
  readonly solids: SolidGather;
  private ahead?: { eyes?: readonly EyeThen[]; override: Chosen | null; seen: SeenGrounds };
  private placing = false;
  constructor(private readonly jobs: Jobs, wake: () => void) {
    this.things.placer.tallies = true;
    this.skeletons = new Skeletons(WORLD_KINDS, jobs);
    this.solids = new SolidGather(jobs, sourceOfKind);
    jobs.onDone(() => { if (!this.batch || !jobs.active) wake(); });
    this.things.onPlaced = wake;
  }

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
    this.itemFaults.clear();
    for (const [key, list] of byCell) {
      const { cell, kind } = list[0]!, found = itemKind(kind);
      if (!found.ok) { this.itemFaults.set(kind, found.error); continue; }
      const items = list.map(e => e.item), text = JSON.stringify(items);
      if (this.hand.get(key)?.text !== text) things.put(cell, found.value, items);
      hand.set(key, { cell, kind: found.value, text });
    }
    for (const [key, { cell, kind }] of this.hand) if (!hand.has(key)) { things.drop(cell, kind); things.placer.forget(cell, kind); }
    this.hand = hand;
  }

  begin({ items }: BareRequest) { this.count = 0; if (items) this.set(items); }
  levels({ request, camera, bodies, shot, systems }: WorldAsk) {
    return { things: this.level(bodies, camera, request, !shot || shot.things, shot?.byKind, systems) };
  }

  about(key: string) {
    for (const { key: own, kind, cell, item } of this.things.index.all()) if (own === key)
      return { kind: kind.id, cell, heightM: kind.heightM?.(item.data), record: item.data };
  }

  get faults() { return [...this.jobs.faults, ...Array.from(this.itemFaults.values(), fault => 'Unknown kind of thing: ' + fault.id)]; }
  get leftOut() { return this.solids.numbers.dropped; }
  private readonly moves: RoomMove[] = [];
  private movesKept() {
    const { things, placed, dropped, errorPx, bytes } = this.solids.numbers, last = this.moves.at(-1);
    if (last?.things === things && last.dropped === dropped && last.errorPx === errorPx) return;
    this.moves.push({ atMs: profileMs(), things, placed, dropped, errorPx, bytes });
    if (this.moves.length > MOVES_KEPT) this.moves.shift();
  }
  get room() { return { ...this.solids.numbers, roomBytes: ROOM_BYTES, moves: this.moves }; }
  count = 0;

  level(scene: BodyScene | null, camera: CameraState, { ahead, picture, pictureBands, debug }: BareRequest, shown: boolean, byKind?: ByKind, systems?: WorldAsk['systems']): WorldLevel<Cell> {
    return {
      here: () => scene ? [{ address: `${scene.frame.id}/things` }] : [],
      size: () => ({ distanceM: 0, radiusM: 0, errorM: 0 }),
      children: () => [],
      flat: ({ address }, { frames }, out) => {
        this.batch = !!byKind;
        // source: MEASURED in the meadow's arrival (31 December 2026), 553 tallies took 18.8 s of the hands while 84 cells of plants took 5.3; they feed only the marks of what is not made yet
        this.things.placer.tallies = !pictureBands || !!byKind;
        const now = scene && this.place(scene, camera, frames, ahead, systems);
        if (!now || !shown) return;
        const pictured = !!picture && (!!pictureBands || !debug.items) && !byKind;
        if (pictured) this.solid(out, camera, now, ahead, pictureBands);
        const missing = pictured ? this.solids.waitingFor : Array.from({ length: this.skeletons.missing }, (_, i) => 'plant ' + (i + 1));
        const marked = out.marksLayer('marks') || out.marksLayer('lines');
        const marks = marked ? this.draw(out, camera, now, byKind ?? new Map()) : 0;
        this.count += pictured ? this.solids.numbers.things : marks;
        return [...this.placing ? [`${address}/places`] : [], ...Array.from({ length: this.things.placer.missing }, (_, i) => `${address}/cell ${i + 1}`), ...missing.map(what => `${address}/${what}`)];
      },
    };
  }

  private place(scene: BodyScene, camera: CameraState, frames: FlightFrames, eyes?: readonly EyeThen[], systems?: WorldAsk['systems']) {
    const { things, jobs } = this;
    const other = [...systems?.values() ?? []].flatMap(view => view.scene.frame.id === scene.frame.id ? [] : [{ bodies: view.scene, camera, frames: view.frames }]);
    const seen = groundsInView(things, [{ bodies: scene, camera, frames }, ...other], jobs);
    if (!this.ahead || this.ahead.eyes !== eyes || this.ahead.override !== things.override) {
      const views = (eyes ?? []).flatMap(({ bodies, camera, frames }) => bodies ? [{ bodies, camera, frames }] : []);
      this.ahead = { eyes, override: things.override, seen: groundsInView(things, views, jobs) };
    }
    const ahead = this.ahead.seen;
    const placed = things.placer.updateWithin(this.batch ? Infinity : SHARE_MS, [...new Set([...seen.kinds, ...ahead.kinds])], seen.grounds, (kind, ground) => {
      const chosen = (seen.choices.get(ground) ?? ahead.choices.get(ground))?.[kind.with ?? kind.id];
      return chosen ? settingsOf(kind, chosen) : undefined;
    }, () => jobs, this.places, cameraFocalPx(camera), ahead.grounds);
    this.placing = placed === undefined;
    return new FramesNow(camera, frames, scene.time);
  }

  private solid(out: FlatScene, camera: CameraState, now: FramesNow, ahead: readonly EyeThen[] = [], bands = visibleBands) {
    const later = ahead.flatMap(({ bodies, camera, frames }) => bodies ? [new FramesNow(camera, frames, bodies.time)] : []);
    const { wished, awaiting } = this.things.placer;
    for (const kind of wished) {
      const source = sourceOfKind(kind.id), { layers } = kind.place!;
      const takers = (side: Side) => layers.flatMap(({ givesWay }) => givesWay?.[side] ?? []), near = takers('near'), far = takers('far');
      if (source) out.solidsOut.program(kind.id, () => source, near.length || far.length ? { near, far } : undefined);
    }
    out.solidsOut.await(awaiting);
    this.solids.show(out.solidsOut, { entries: out.standing.length ? [...this.things.index.all(), ...out.standing] : this.things.index.all(), ...!out.standing.length && { version: this.things.index.version }, now, ahead: later, camera, focalPx: cameraFocalPx(camera), bands });
    this.movesKept();
    for (const id of out.solidsOut.frames()) {
      const frame = now.frame(id);
      if (frame) out.space(frame);
      for (let body = frame?.parent; body; body = body.parent) { const ground = now.frame(body.id + '/ground'); if (ground && ground !== frame) out.space(ground); }
    }
  }

  private draw(out: FlatScene, camera: CameraState, now: FramesNow, byKind: ByKind) {
    const { things } = this, focal = cameraFocalPx(camera);
    const candidates: Seen[] = [];
    for (const entry of things.index.all()) {
      const item = seen(entry, now);
      if (item) candidates.push(item);
    }
    const { items } = pick(candidates, camera, focal);
    const plants: Plant[] = [], marks = new Map<Plant, number>();
    let count = 0;
    for (const one of items) {
      const { entry, offset, at, own } = one, { kind, item } = entry;
      const frame = out.space(now.frame(item.place.frame)!);
      out.by = entry.key;
      const row = byKind.get(kind.id) ?? { count: 0, colour: levelColour(WORLD_KINDS.indexOf(kind), 0, WORLD_KINDS.length - 1) };
      const metres = now.in(item.place.frame)!.metres;
      const pin = (at0: Vec3, piece?: object) => {
        const depthM = -at[2] - along(at0, one, 2), heightM = kind.heightM?.(item.data, piece) ?? 0;
        if (depthM <= 0) return;
        const pxPerM = focal / depthM, besidePx = Math.abs(at[0] + along(at0, one, 0)) * pxPerM - camera.width / 2, overPx = Math.abs(at[1] + along(at0, one, 1)) * pxPerM - camera.height / 2;
        const heightPx = heightM * pxPerM, outPx = Math.max(besidePx, overPx), inPicture = outPx <= 0;
        if (inPicture) { row.count++; count++; }
        const grown = heightPx >= MARK_PX && outPx < heightPx && kind.grows?.of(item.data, piece);
        if (grown) {
          const plant = { ...grown, by: entry.key, kind, at: at0, heightM, pxPerM, frame, offset, axes: own, metres };
          plants.push(plant);
          if (inPicture) marks.set(plant, row.colour);
        } else if (inPicture) { out.by = entry.key; markAt(out, frame, at0, offset, own, metres, heightM, heightPx, row.colour); }
      };
      if (item.pieces && kind.piece?.row.fixed?.at === 'vec3f') {
        for (const piece of item.pieces) {
          pin(kind.piece.values(piece).at as Vec3, piece);
        }
      } else pin([0, 0, 0]);
      if (row.count) byKind.set(kind.id, row);
    }
    for (const plant of this.skeletons.draw(out, plants)) {
      const colour = marks.get(plant), { frame, at, offset, axes, metres, heightM, pxPerM } = plant;
      if (colour === undefined) continue;
      out.by = plant.by ?? '';
      markAt(out, frame, at, offset, axes, metres, heightM, heightM * pxPerM, colour);
    }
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
