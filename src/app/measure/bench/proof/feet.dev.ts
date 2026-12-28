import type { Missing } from '../../missing.dev';
import { CELLS, direction, faceOf, texelM } from '../../../../core/math/geometry/cube';
import type { AnyKind, Cell } from '../../../../engine/run/things/kind';
import { Feet, type Footing } from '../../../../engine/simulate/solid/feet';
import { STAND, STEPS } from '../../../../engine/simulate/solid/visitor';
import { along, cross, dot, flat, len, mul, sub, unit, type Vector3 } from '../../../../engine/simulate/solid/geometry/vec';
import { standing, inFrame } from '../../../../core/physics/frames/stand';
import { cottage, laidBuilding } from '../../../../kinds/built/masonry/world';
import { heldCount } from '../../../../makers/land/planet-sites/land/ground/held';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { Frame, Vec3 } from '../../../../core/physics/frames/coordinates';
import type { Near } from '../../../../engine/simulate/solid/near';
import type { Things } from '../../../../engine/run/things/index';
import type { CloseGround } from '../../../../kinds/land/planet/land/ground/close.gpu';
import type { PageTable } from '../../../../kinds/land/planet/land/page/table';
import type { Visit } from '../../../../session/star-systems/system';

interface FootVisit {
  readonly session: Pick<Visit, 'flightFrames' | 'clock'> & {
    renderer: {
      solids: Near | null;
      things: Things;
      inspection: { land: NonNullable<CloseGround['land']> & { table: PageTable } };
    };
  };
  look(frame: Frame, eye: Vec3, direction: Vec3, up: Vec3, fovDeg: number): void;
  draw(): Promise<void>;
  beat(): Promise<number>;
}

export function acrossSeam(up: Vector3, ground: Footing) {
  const { face, u, v } = faceOf(up);
  const house = cottage(face);
  let level = 0;
  while (texelM(ground.radiusM, level + 1) * CELLS > house.longM) level++;
  const step = 2 / 2 ** level;
  const edge = Math.round(u / step) * step, mid = (Math.floor(v / step) + .5) * step;
  const normal = direction(face, edge, mid);
  const ahead = unit(flat(direction(face, edge + step, mid), normal));
  const east = standing(normal);
  const heading = Math.atan2(dot(ahead, [...inFrame(east, [0, 1, 0])]), dot(ahead, [...inFrame(east, [1, 0, 0])]));
  const turn = standing(normal, heading);
  const at = (distanceM: number, heightM: number) => {
    const n = unit(along(mul(normal, ground.radiusM), ahead, distanceM));
    return mul(n, ground.radiusM + ground.height(n) + heightM);
  };
  const offset = at(house.longM / 2 + 1, 0);
  return { house, turn, ahead, normal, offset, level, start: at(-1, STAND), page(eye: Vector3) {
    const p = faceOf(eye);
    return { face: p.face, level, i: Math.floor((p.u + 1) / step), j: Math.floor((p.v + 1) / step) };
  } };
}

interface Walk { stood: boolean; driftM: number; walkedM: number; pages: number; crossed: boolean; wallGapM: number; pushM: number }
export async function footsteps(visit: FootVisit): Promise<Result<Walk, Missing>> {
  const s = visit.session, { land } = s.renderer.inspection, here = land.under;
  const solid = s.flightFrames().solid?.find(b => b.frame.id.endsWith('/' + here?.sphere.id));
  const near = s.renderer.solids;
  if (!here?.sphere.gravity || !solid?.height || !near) return failed({ kind: 'ground', message: 'Ground height, gravity or solid bodies unavailable' });
  const footing = { radiusM: solid.radius, height: solid.height, gravity: here.sphere.gravity, version: () => heldCount };
  const test = acrossSeam(here.n, footing);
  const { house, offset, ahead, normal, turn } = test, frame = solid.ground.id;
  const home = test.page(offset);
  const cell: Cell = { frame, level: home.level, at: [home.face, home.i, home.j], layer: -1 };
  const feet = new Feet(frame, footing, STAND), right = cross(ahead, normal);
  let eye = test.start;
  const display = async () => {
    visit.look(solid.ground, eye, ahead, normal, 65);
    await visit.draw();
  };
  const things = s.renderer.things;
  things.put(cell, laidBuilding as AnyKind, [{ n: 0, place: { frame, offset, turn }, data: house }]);
  try {
    await display();
    let puts = near.about(frame, eye, 1, s.clock.now);
    while (near.waiting) {
      await visit.beat();
      puts = near.about(frame, eye, 1, s.clock.now);
    }
    if (!puts.length) return failed({ kind: 'wall', message: 'No solid objects beside the wall' });
    const pages = new Set<number>();
    const walk = (forward: number, seconds: number) => {
      for (let i = 0; i < seconds * STEPS; i++) {
        const wish = { forward, right: 0, up: 0, fast: false };
        eye = feet.go(eye, ahead, right, wish, puts) ?? eye;
        const slot = land.table.find({ ...test.page(eye), ball: here.row });
        if (slot >= 0) pages.add(slot);
      }
    };
    walk(0, 1);
    const start = eye;
    walk(0, 1);
    const driftM = len(sub(eye, start)), stood = feet.stands === 'ground';
    for (let i = 0; i < 4; i++) { walk(1, .5); await display(); }
    const gap = () => dot(sub(offset, eye), ahead) - house.longM / 2;
    const wallGapM = gap();
    walk(1, 1);
    const pushM = Math.abs(gap() - wallGapM);
    await display();
    return succeeded({ stood, driftM, walkedM: dot(sub(eye, start), ahead), pages: pages.size,
      crossed: test.page(eye).i === test.page(start).i + 1, wallGapM, pushM });
  } finally { things.drop(cell, laidBuilding as AnyKind); }
}
