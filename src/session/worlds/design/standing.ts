import { childFrame, convert, PC_PER_KM, type Frame } from '../../../core/physics/frames/coordinates';
import { len, sub } from '../../../core/math/vec';
import { broken } from '../../../core/result';
import type { Eye } from '../../../engine/render/level/world';
import type { StarHome } from '../../../engine/render/star-life/level';
import type { BodyScene } from '../../../engine/simulate/worlds/scene';
import { mpcOf } from '../../../universe/catalogue/place';
import type { GalaxyWish } from '../../galaxy/search';
import { homedDesigns, type HomedDesign } from './home';
import { heard } from '../../../core/workers/spawn';

// source: OURS, the search for a galaxy takes some seconds, so it begins this many times farther out than the first pixel of the design
const SEARCH_LEAD = 10;
// source: ESTIMATE, spirals of the size of the Milky Way stand some 5 Mpc apart, so the nearest to a point is never this far from it
const HOME_REACH_MPC = 40;

export class StandingDesigns {
  private readonly stood = new WeakMap<Frame, Map<string, BodyScene>>();

  private readonly near = new WeakMap<Frame, readonly HomedDesign[]>();

  private makers?: Pick<typeof import('./index'), 'designNamed'> & Pick<typeof import('./scene'), 'sceneOfDesign' | 'seatOf'>;
  private coming = false;

  constructor(private readonly galaxyOf: (wish: GalaxyWish) => string | undefined, private readonly wake: () => void = () => {}) {}

  private open() {
    if (this.coming) return;
    this.coming = true;
    heard(Promise.all([import('./index'), import('./scene')]).then(([{ designNamed }, { sceneOfDesign, seatOf }]) => { this.makers = { designNamed, sceneOfDesign, seatOf }; this.wake(); }), 'The makers of the designed places');
  }

  *in({ galaxy: { address, frame, stars } }: StarHome, eye: Eye, shown: ReadonlyMap<string, unknown>): Generator<BodyScene> {
    if (!stars) return;
    const [x, y, z] = convert(eye.at, frame).offset, unitM = frame.unitPc * 1000 / PC_PER_KM;
    const from = this.placesOf(frame);
    if (!from.length) return;
    const visited = new Set(Array.from(shown.keys(), key => key.split('>')[0]));
    for (const { name, reachM, home: { wish, spot } } of from) {
      const aways = Math.hypot(x - spot[0], y - spot[1], z - spot[2]) * unitM / (reachM * eye.focalPx);
      if (aways >= SEARCH_LEAD || visited.has(name) || this.galaxyOf(wish) !== address || aways >= 1 && this.makers) continue;
      if (this.makers) yield this.scene(this.makers, name, frame, eye);
      else this.open();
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

  private scene({ designNamed, sceneOfDesign, seatOf }: NonNullable<StandingDesigns['makers']>, name: string, galaxy: Frame, { time }: Eye) {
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
