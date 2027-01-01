import { drawFor, type StellarDraw } from './stellar-index';
import { visitRing } from '../../makers/cosmos/galaxy/subsystems/stars/starfield/tree/branches';
import { PC_PER_KPC } from '../../core/physics/frames/coordinates';
import { buildGalaxyStructureContext, type GalaxyStructureContext } from '../../makers/cosmos/galaxy/subsystems/galaxy-field';
import { CameraStarfieldRefiner } from '../../makers/cosmos/galaxy/subsystems/stars/camera-starfield';
import { STELLAR_POINT_FLOATS as stride, type ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import { compareStars, type StarAt, type Vector3 } from '../../names/place/where';
import { deadBeside, held, SINGLE_STAR_LEVEL, starOf } from '../../session/galaxy/star';
import { wordOf, type StarPlace } from '../../universe/address';
import { vtCellSize, VT_LEVEL_MAX } from '../../universe/web/lattice';

export type LocatedStar = StarAt & { in: StarPlace; massSun: number; atPc?: Vector3 };

function* decoded(galaxy: number, ctx: GalaxyStructureContext, oldest: number, block: Float32Array): Generator<LocatedStar> {
  const words = new Uint32Array(block.buffer, block.byteOffset, block.length);
  for (let i = 0; i < block.length; i += stride) {
    const star = starOf(galaxy, ctx, held(block, words, i));
    if (star.light > 0) yield star;
    const dead = deadBeside(galaxy, star, oldest, ctx);
    if (dead) yield dead;
  }
}

const matching = (place: StarPlace) => (star: LocatedStar) => star.in.every((v, i) => v === place[i]);

export class CellStars {
  private readonly ctx: GalaxyStructureContext;
  private readonly cells = new CameraStarfieldRefiner();

  constructor(params: ProceduralGalaxyParams, private readonly galaxy: number, private readonly oldest: number) {
    this.ctx = buildGalaxyStructureContext(params);
    this.cells.setWorkerContext('one cell', this.ctx);
  }

  star(place: StarPlace) {
    const [level, x, y, z] = place;
    for (const star of decoded(this.galaxy, this.ctx, this.oldest, this.cells.candidates(level, x, y, z))) {
      if (matching(place)(star)) return { star, unitPc: this.ctx.units.kpcPerUnit * PC_PER_KPC };
    }
    return undefined;
  }
}

export class StarField {
  private readonly model = new CameraStarfieldRefiner();
  private readonly prepare;
  protected indexed?: ReturnType<typeof drawFor>;
  private shape?: Pick<ReturnType<typeof drawFor>, 'ctx' | 'decoded'>;

  constructor(readonly params: ProceduralGalaxyParams, protected readonly galaxy: number, protected readonly oldest = Infinity,
    allRanks = false, private prepared?: StellarDraw) {
    this.prepare = () => drawFor(this.model, params, galaxy, oldest, allRanks, this.prepared);
  }

  supply(draw: StellarDraw) {
    if (!this.indexed) this.prepared = draw;
  }

  // source: OURS, a star in a cell of its own hangs on the shape of its galaxy and the clusters beside it, so nothing else of it is made for one
  onlyCells(anchors: Float64Array) {
    if (this.indexed || this.prepared || this.shape) return;
    const ctx = buildGalaxyStructureContext(this.params);
    ctx.anchors = Array.from({ length: anchors.length / 4 }, (_, n) => ({ x: anchors[4 * n]!, y: anchors[4 * n + 1]!, z: anchors[4 * n + 2]!, radius: anchors[4 * n + 3]!, lum1e6Lsun: 0, logAge: 0, logZ: 0, kind: 0 }));
    this.shape = { ctx, decoded: new WeakMap() };
    this.model.setWorkerContext('one cell', ctx);
  }

  private get draw() {
    if (!this.indexed) { this.indexed = this.prepare(); this.shape = undefined; }
    return this.indexed;
  }
  private get cells() {
    if (this.prepared) return this.draw;
    return this.shape ?? this.draw;
  }
  get refiner() {
    void this.cells;
    return this.model;
  }
  get ctx(): GalaxyStructureContext { return this.cells.ctx; }
  get unitPc() { return this.ctx.units.kpcPerUnit * PC_PER_KPC; }

  get bright() { return this.draw.bright; }

  stellarDraw(): StellarDraw {
    const { ctx, light, bright } = this.draw;
    return { ctx, light, bright };
  }

  private words(block: Float32Array) {
    return new Uint32Array(block.buffer, block.byteOffset, block.length);
  }

  block(level: number, x: number, y: number, z: number): readonly LocatedStar[] {
    return this.candidates(level, x, y, z);
  }

  candidates(level: number, x: number, y: number, z: number): readonly LocatedStar[] {
    const block = level ? this.refiner.candidates(level, x, y, z) : this.bright;
    const { decoded: known } = this.cells, cached = known.get(block);
    if (cached) return cached;
    const stars = [...decoded(this.galaxy, this.ctx, this.oldest, block)];
    known.set(block, stars);
    return stars;
  }

  // source: heap snapshot of a crew worker, 48 MB for the 70,000 bright stars of one galaxy with the elements of each
  brightStars(): Generator<LocatedStar> { return decoded(this.galaxy, this.ctx, this.oldest, this.bright); }

  ring(at: Vector3, k: number): LocatedStar[] {
    const hits: { star: LocatedStar; distance: number }[] = [];
    for (let level = SINGLE_STAR_LEVEL; level <= VT_LEVEL_MAX; level++) {
      const wide = vtCellSize(level), centre = at.map(v => Math.floor(v / wide)) as Vector3;
      visitRing(centre, k, (x, y, z) => {
        for (const star of this.block(level, x, y, z)) {
          if (star.light > 0) hits.push({ star, distance: Math.hypot(star.at[0] - at[0], star.at[1] - at[1], star.at[2] - at[2]) });
        }
      });
    }
    return hits.sort((p, q) => p.distance - q.distance || p.star.seed - q.star.seed || compareStars(p.star, q.star)).map(hit => hit.star);
  }

  star(place: StarPlace): StarAt | null {
    return this.drawn(place);
  }

  drawn(place: StarPlace): LocatedStar | null {
    const [level, x, y, z] = place;
    const matches = matching(place);
    if (level) return this.block(level, x, y, z).find(matches) ?? null;
    const offset = this.draw.offsets.get(wordOf(place));
    if (offset === undefined) return null;
    const star = starOf(this.galaxy, this.ctx, held(this.bright, this.words(this.bright), offset));
    return star.light > 0 && matches(star) ? star : null;
  }
}
