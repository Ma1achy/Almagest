/** Stars of galaxies nobody is in: the star field of a galaxy made from its record alone, one cell at a time. Slow for the first star of a galaxy (its gas and births), quick after. */
import { galaxyScene } from '../session/galaxy-scene';
import { generateProceduralSplats } from '../photometric/procedural';
import { isComposed } from '../photometric/scene/galaxy-spec';
import { CameraStarfieldRefiner } from '../photometric/subsystems/camera-starfield';
import type { GalaxyStructureContext } from '../photometric/subsystems/galaxy-field';
import { RADIATIVE_SPLAT_3D_FLOATS as N, Word, type ProceduralGalaxyParams } from '../photometric/types';
import type { Galaxy } from '../photometric/census/galaxy';
import type { StarAt } from '../names/where';
import { deadBeside, held, starOf } from '../session/star';
import { DEAD, drawnSeed, galaxySeed, wordOf, type StarPlace } from '../universe/address';
import type { Sky } from '../universe/catalogue';
import { NONE, oldestStar, type Common } from '../universe/common';
import { nowIn } from '../universe/now';
import type { Address } from '../universe/interface';

export class StarField {
  private readonly refiner = new CameraStarfieldRefiner(); private readonly bright: Float32Array; readonly ctx: GalaxyStructureContext;
  constructor(params: ProceduralGalaxyParams, private readonly galaxy: number, private readonly oldest = Infinity) {
    const data = generateProceduralSplats(params); this.ctx = data.structureCtx;
    this.bright = this.refiner.setModel('far', this.ctx, data.resolvedStarLum1e6LsunR).baseStars;
  }
  star(p: StarPlace): StarAt | null {
    if (p[4] >= DEAD && p[0]) { const of = this.star([p[0], p[1], p[2], p[3], p[4] - DEAD]); return of?.in ? deadBeside(this.galaxy, { ...of, in: of.in }, this.oldest) : null; }
    const block = p[0] ? this.refiner.cell(p[0], p[1], p[2], p[3]) : this.bright, words = new Uint32Array(block.buffer, block.byteOffset, block.length), word = wordOf(p);
    for (let o = 0; o + N <= block.length; o += N) if (words[o + Word.seed_id] === word) { const s = starOf(this.galaxy, this.ctx, held(block, words, o)); return s.light > 0 && s.in.every((x, i) => x === p[i]) ? s : null; }
    return null;
  }
}
export class FarStars {
  private readonly fields = new Map<string, StarField | null>();
  constructor(private readonly sky: Pick<Sky, 'recordNow'>, private readonly universe: number, private readonly how: Common = NONE) {}
  /** Null where there is no such star, and in galaxies that are merging: their stars go with tides that are worked out on the way there. */
  star(g: Address, p: StarPlace): StarAt | null {
    const key = JSON.stringify(g); let f = this.fields.get(key);
    if (f === undefined) {
      const params = galaxyScene(this.sky.recordNow(g, nowIn(this.how).eta).galaxy as Galaxy, drawnSeed(this.universe, g));
      f = isComposed(params) ? null : new StarField(params, galaxySeed(this.universe, g), oldestStar(this.how));
      if (this.fields.size > 2) this.fields.delete(this.fields.keys().next().value!);
      this.fields.set(key, f);
    }
    return f?.star(p) ?? null;
  }
}
