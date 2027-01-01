import { PC_PER_KPC } from '../../core/physics/frames/coordinates';
import { countedBlock } from '../../makers/cosmos/galaxy/subsystems/stars/starfield/tree/blocks';
import { visitWeights } from './weights';
import { brightSteps, brightSummary } from './bright';
import type { StellarDraw, PreparedStars } from './stellar-index';
import { BoundedMap } from '../../core/memory/cache';
import type { StarAt } from '../../names/place/where';
import type { ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import { catalogueStar, locatedStar } from './reading';
import { broken, succeeded } from '../../core/result';
import type { GalaxyLaws } from '../../makers/cosmos/galaxy/laws/face';
import { keepRegions, regionsAtSteps, type Regions } from '../../makers/cosmos/galaxy/laws/nebulae';
import { reading } from '../../makers/cosmos/galaxy/physics/reading';
import { CLUSTER_RANK, families } from '../../makers/cosmos/galaxy/physics/nebular/families';
import { groupsOf, inGroup } from '../../makers/cosmos/galaxy/subsystems/stars/starfield/tree/groups';
import { census, type StellarRoot, type StellarPath } from '../../makers/cosmos/galaxy/subsystems/stars/starfield/tree/census';
import { FAINT_RANK } from '../../makers/cosmos/galaxy/subsystems/stars/starfield/tree/individuals';
import type { StellarBranches, TreeStar } from '../../makers/cosmos/galaxy/subsystems/stars/gives';
import type { StarPlace } from '../../universe/address';
import type { Answer } from '../../universe/address/faces';
import { placeKey } from '../../universe/address/place-key';
import type { Moment } from '../../universe/time/clock';
import { StarField, type LocatedStar } from './field';
import { blocksOf } from './catalogue';

export interface PointCache {
  root?: StellarRoot;
  record?: import('../../universe/interface').GalaxyRecord;
}

export interface FieldSource {
  readonly galaxy: string;
  readonly seed: number;
  readonly moment: Moment;
  laws(structure?: StarField['ctx']): GalaxyLaws;
}

export class CatalogueField extends StarField {
  private path?: Answer<StellarPath>;
  private structure?: GalaxyLaws;
  private parts?: ReturnType<typeof families>;
  private held?: Answer<StellarBranches>;
  private summary?: ReturnType<typeof brightSummary>;
  private readonly selected = new WeakMap<readonly LocatedStar[], readonly LocatedStar[]>();
  private readonly blocks;

  constructor(params: ProceduralGalaxyParams, galaxySeed: number, oldestGyr: number, private readonly source: FieldSource, prepared?: StellarDraw | PreparedStars) {
    super(params, galaxySeed, oldestGyr, true, prepared);
    this.blocks = blocksOf(this, source.galaxy, prepared && 'base' in prepared ? prepared.base : undefined);
  }

  override block(level: number, x: number, y: number, z: number): readonly LocatedStar[] {
    const candidates = this.candidates(level, x, y, z);
    if (!level || !candidates.length) return candidates;
    const saved = this.selected.get(candidates);
    if (saved) return saved;
    const tree = this.branches();
    if (!tree.ok) return broken('Open the seeded stellar census before asking for its blocks.');
    const block = tree.value.block(level, x, y, z);
    if (!block.ok) return broken('Use lattice coordinates for stellar blocks.');
    return this.select(candidates, block.value.stars);
  }

  private select(candidates: readonly LocatedStar[], rows: readonly TreeStar[]) {
    const ranks = new Set(rows.map(star => star.place[4]));
    const stars = candidates.filter(star => ranks.has(star.in[4]));
    this.selected.set(candidates, stars);
    return stars;
  }

  lookup(place: StarPlace, cache?: PointCache): Answer<LocatedStar> {
    if (needsBranches(place)) {
      const row = this.read(place, cache);
      return row.ok ? succeeded(locatedStar(this.galaxy, this.unitPc, row.value)) : row;
    }
    const [level, x, y, z] = place;
    if (level && (this.path || !this.held)) {
      const candidates = this.candidates(level, x, y, z);
      const found = candidates.find(row => row.in.every((v, i) => v === place[i]));
      if (!found) return this.blocks.absent(place);
      const saved = this.selected.get(candidates);
      if (saved) return saved.includes(found) ? succeeded(found) : this.blocks.absent(place);
      const path = this.fieldPath(cache);
      if (!path.ok) return path;
      const block = path.value.block(level, x, y, z);
      if (!block.ok) return block;
      return this.select(candidates, block.value.stars).includes(found) ? succeeded(found) : this.blocks.absent(place);
    }
    const drawn = this.drawn(place);
    return drawn ? succeeded(drawn) : this.blocks.absent(place);
  }

  override star(place: StarPlace): StarAt | null {
    const found = this.lookup(place);
    return found.ok ? found.value : null;
  }

  branches(): Answer<StellarBranches> {
    const { galaxy, seed, moment, laws } = this.source;
    if (this.held) return this.held;
    this.held = census(galaxy, laws(), seed, moment, this.blocks);
    if (this.held.ok) this.refiner.useCatalogue(this.held.value);
    return this.held;
  }

  override get unitPc() {
    return !this.indexed && this.structure ? this.structure.structure.units.kpcPerUnit * PC_PER_KPC : super.unitPc;
  }

  private pointLaws() {
    return this.structure ??= this.source.laws(this.ctx);
  }

  private families() {
    return this.parts ??= families(this.structure ??= this.source.laws(this.indexed?.ctx), this.source.moment);
  }

  // source: OURS, the young stars of a galaxy are drawn before its tree is asked for, for that draws what is not there in one piece
  *branchSteps(young?: readonly (Regions | null)[]): Generator<void, Answer<StellarBranches>> {
    const regions = yield* this.regionSteps(young);
    if (!regions.ok) return regions;
    yield;
    return this.branches();
  }

  private *regionSteps(young?: readonly (Regions | null)[]): Generator<void, Answer<void>> {
    this.pointLaws();
    if (young) this.families().forEach((part, i) => { if (young[i]) keepRegions(part.laws, part.moment, young[i]); });
    yield;
    for (const { laws, moment } of this.families()) {
      const regions = reading(yield* regionsAtSteps(laws, moment));
      if (!regions.ok) return regions;
    }
    return succeeded(undefined);
  }

  *rootSteps(young?: readonly (Regions | null)[]): Generator<void, Answer<StellarRoot>> {
    const regions = yield* this.regionSteps(young);
    if (!regions.ok) return regions;
    this.summary ??= yield* brightSteps(...this.brightOf());
    const found = this.fieldPath();
    return found.ok ? succeeded(found.value.root) : found;
  }

  private brightOf(): Parameters<typeof brightSummary> {
    return [this.galaxy, this.ctx, this.oldest, this.unitPc, this.bright];
  }

  private fieldPath(cache?: PointCache) {
    if (!this.path) {
      const { galaxy, seed, moment } = this.source;
      const point = { root: cache?.root, parts: () => this.families(), bright: () => this.summary ?? brightSummary(...this.brightOf()),
        anchors: () => Float64Array.from(this.ctx.anchors.flatMap(({ x, y, z, radius }) => [x, y, z, radius])) };
      const block = countedBlock((level, x, y, z) => {
        const rows: TreeStar[] = [];
        const raw = this.refiner.candidates(level, x, y, z);
        visitWeights(this.galaxy, this.ctx, this.oldest, raw, star => rows.push(catalogueStar(galaxy, this.unitPc, star)));
        return rows;
      });
      this.path = census(galaxy, this.pointLaws(), seed, moment, { ...this.blocks, block }, point);
    }
    if (cache && this.path.ok) cache.root = this.path.value.root;
    return this.path;
  }

  read(place: StarPlace, cache?: PointCache): Answer<TreeStar> {
    if (!needsBranches(place)) return this.blocks.member(place);
    const { galaxy } = this.source;
    const address = placeKey({ galaxy, star: place });
    if (this.held) return this.held.ok ? this.held.value.star(address) : this.held;
    if (place[4] >= CLUSTER_RANK) {
      const groups = groupsOf(galaxy, this.families(), place);
      if (!groups.ok) return groups;
      const group = groups.value[0];
      return group ? inGroup(group, place[4], address) : this.blocks.absent(place);
    }
    const path = this.fieldPath(cache);
    return path.ok ? path.value.faint(place, address) : path;
  }
}

export const needsBranches = (place: StarPlace) => place[0] > 0 && place[4] >= FAINT_RANK;

const fields = new BoundedMap<string, CatalogueField>(3);

export function sharedField(params: ProceduralGalaxyParams, galaxySeed: number, oldestGyr: number, source: FieldSource, prepared?: StellarDraw | PreparedStars) {
  const key = JSON.stringify([source.seed, source.galaxy, String(source.moment), galaxySeed, oldestGyr, params]);
  const field = fields.getOrMake(key, () => new CatalogueField(params, galaxySeed, oldestGyr, source, prepared));
  if (prepared) field.supply(prepared);
  return field;
}
