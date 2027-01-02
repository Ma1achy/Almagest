import { childFrame, convert, PC_PER_KM, type Frame } from '../../../core/physics/frames/coordinates';
import { len, sub } from '../../../core/math/vec';
import { broken } from '../../../core/result';
import type { Eye } from '../../../engine/render/level/world';
import type { StarHome } from '../../../engine/render/star-life/level';
import { systemFrames, type BodyScene } from '../../../engine/simulate/worlds/scene';
import { mpcOf } from '../../../universe/catalogue/place';
import type { GalaxyWish } from '../../galaxy/search';
import { homedDesigns, type HomedDesign } from './home';
import { designNamed, isDesigned, sceneOfDesign, seatOf } from './index';
import { designBranches } from './branches';

// source: OURS, the search for a galaxy takes some seconds, so it begins this many times farther out than the first pixel of the design
const SEARCH_LEAD = 10;
// source: ESTIMATE, spirals of the size of the Milky Way stand some 5 Mpc apart, so the nearest to a point is never this far from it
const HOME_REACH_MPC = 40;

export class StandingDesigns {
  readonly has = isDesigned;
  readonly branches = designBranches;
  readonly frames = systemFrames;

  private readonly stood = new WeakMap<Frame, Map<string, BodyScene>>();

  private readonly near = new WeakMap<Frame, readonly HomedDesign[]>();

  constructor(private readonly galaxyOf: (wish: GalaxyWish) => string | undefined) {}

  *in({ galaxy: { address, frame, stars } }: StarHome, eye: Eye, shown: ReadonlyMap<string, unknown>): Generator<BodyScene> {
    if (!stars) return;
    const [x, y, z] = convert(eye.at, frame).offset, unitM = frame.unitPc * 1000 / PC_PER_KM;
    const from = this.placesOf(frame);
    if (!from.length) return;
    const visited = new Set(Array.from(shown.keys(), key => key.split('>')[0]));
    for (const { name, reachM, home: { wish, spot } } of from) {
      const aways = Math.hypot(x - spot[0], y - spot[1], z - spot[2]) * unitM / (reachM * eye.focalPx);
      if (aways >= SEARCH_LEAD || visited.has(name) || this.galaxyOf(wish) !== address || aways >= 1) continue;
      yield this.scene(name, frame, eye);
    }
  }

  private placesOf(galaxy: Frame) {
    let near = this.near.get(galaxy);
    if (!near) {
      const at = mpcOf(galaxy);
      this.near.set(galaxy, near = homedDesigns().filter(({ home }) => len(sub(at, [...home.wish.fromMpc])) < HOME_REACH_MPC));
    }
    return near;
  }

  private scene(name: string, galaxy: Frame, { time }: Eye) {
    let held = this.stood.get(galaxy);
    if (!held) this.stood.set(galaxy, held = new Map());
    const before = held.get(name);
    if (before?.time === time) return before;
    const design = designNamed(name);
    if (!design) broken('A design with a place has a record');
    const scene = sceneOfDesign(design, time, before?.frame ?? childFrame(seatOf(design, galaxy), { ...design.scene.frame }));
    held.set(name, scene);
    return scene;
  }
}
