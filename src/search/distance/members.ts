import type { PreparedStars } from './draw';
import { BoundedMap } from '../../core/memory/cache';
import type { StarAt } from '../../names/place/where';
import type { ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import { locatedStar } from './reading';
import { broken, succeeded } from '../../core/result';
import type { GalaxyLaws } from '../../makers/cosmos/galaxy/laws/face';
import { census } from '../../makers/cosmos/galaxy/subsystems/stars/starfield/tree/census';
import { FAINT_RANK } from '../../makers/cosmos/galaxy/subsystems/stars/starfield/tree/individuals';
import type { StellarBranches, TreeStar } from '../../makers/cosmos/galaxy/subsystems/stars/gives';
import type { StarPlace } from '../../universe/address';
import type { Answer } from '../../universe/address/faces';
import { placeKey } from '../../universe/address/place-key';
import type { Moment } from '../../universe/time/clock';
import { StarField, type LocatedStar } from './field';
import { blocksOf } from './catalogue';

export interface FieldSource {
  readonly galaxy: string;
  readonly seed: number;
  readonly moment: Moment;
  laws(): GalaxyLaws;
}

export class CatalogueField extends StarField {
  private held?: Answer<StellarBranches>;
  private readonly selected = new WeakMap<readonly LocatedStar[], readonly LocatedStar[]>();
  private readonly blocks;

  constructor(params: ProceduralGalaxyParams, galaxySeed: number, oldestGyr: number, private readonly source: FieldSource, prepared?: PreparedStars) {
    super(params, galaxySeed, oldestGyr, true, prepared);
    this.blocks = blocksOf(this, source.galaxy, prepared?.base);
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
    const ranks = new Set(block.value.stars.map(star => star.place[4]));
    const stars = candidates.filter(star => ranks.has(star.in[4]));
    this.selected.set(candidates, stars);
    return stars;
  }

  lookup(place: StarPlace): Answer<LocatedStar> {
    if (needsBranches(place)) {
      const row = this.read(place);
      return row.ok ? succeeded(locatedStar(this.galaxy, this.unitPc, row.value)) : row;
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

  read(place: StarPlace): Answer<TreeStar> {
    if (!needsBranches(place)) return this.blocks.member(place);
    const branches = this.branches();
    return branches.ok ? branches.value.star(placeKey({ galaxy: this.source.galaxy, star: place })) : branches;
  }
}

export const needsBranches = (place: StarPlace) => place[0] > 0 && place[4] >= FAINT_RANK;

const fields = new BoundedMap<string, CatalogueField>(3);

export function sharedField(params: ProceduralGalaxyParams, galaxySeed: number, oldestGyr: number, source: FieldSource, prepared?: PreparedStars) {
  const key = JSON.stringify([source.seed, source.galaxy, String(source.moment), galaxySeed, oldestGyr, params]);
  return fields.getOrMake(key, () => new CatalogueField(params, galaxySeed, oldestGyr, source, prepared));
}
