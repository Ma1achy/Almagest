import { smoothstep01 } from '../../core/math/smooth';
import { enterFlyFromOrbit } from '../../engine/render/camera/flight/state';
import { positionAt, convert, type Frame } from '../../core/physics/frames/coordinates';
import type { GalaxyAxes } from '../../engine/render/frame/choice';
import { galaxyDistance } from '../../session/flight/galaxy-eye';
import type { BareSession } from '../../session/index';
import type { BareTravel } from '../../session/flight/travel';
import { add, facing, flight, unit, type Flight, type Pose, type Rows, type Vector3 } from '../../ui/flight/travel';

export const rowsOf = (flat: ArrayLike<number>) => [0, 3, 6].map(k => [flat[k]!, flat[k + 1]!, flat[k + 2]!]) as Rows;

export class BareCourse {
  private u = 0;
  private readonly lifts: { by: Vector3; fromU: number }[] = [];
  private shownU = -1;
  private readonly way: Flight;

  constructor(private readonly travel: BareTravel, to: Pose, centre: Vector3, radius: number, readonly end?: () => void, private readonly frame?: Frame, surfaceM?: (way: Vector3) => number) {
    if (travel.camera.mode !== 'fly') enterFlyFromOrbit(travel.camera);
    const from = travel.place(frame);
    this.way = flight({ at: from.at, rows: rowsOf(from.rows) }, to, { centre, radius, surfaceM });
  }

  static toGalaxy(session: BareSession, travel: BareTravel, axes: GalaxyAxes) {
    const { scene } = travel.flightFrames(), { frame } = axes;
    const centre = convert(positionAt(frame, [0, 0, 0]), scene).offset;
    const from = travel.place(), down = rowsOf(from.rows)[1];
    const towards = unit(add(centre, from.at, -1));
    const distance = galaxyDistance(travel.camera) * frame.unitPc / scene.unitPc;
    const to = { at: add(centre, towards, -distance), rows: facing(towards, [-down[0], -down[1], -down[2]]) };
    return new BareCourse(travel, to, centre, 0, () => session.orbitIn(axes));
  }

  get seconds() { return this.way.seconds; }

  lift(by: Vector3) { this.lifts.push({ by, fromU: this.u }); }

  finish() { this.advance(this.seconds); }

  advance(dt: number) {
    this.u = Math.min(1, this.u + dt / this.way.seconds);
    if (this.u === 1) this.show();
    return this.u === 1;
  }

  show() {
    if (this.u === this.shownU) return;
    this.shownU = this.u;
    const { at, rows } = this.way.at(this.u);
    const frame = this.frame && (this.travel.flightFrames().known.find(known => known.id === this.frame!.id) ?? this.frame);
    this.travel.put({ at: this.lifts.reduce((to, { by, fromU }) => add(to, by, fromU < 1 ? smoothstep01(fromU, 1, this.u) : 1), at), rows: rows.flat() }, frame);
  }
}
