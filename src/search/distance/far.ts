import type { GalaxyDraw } from '../../session/galaxy/draw';
import { BoundedMap } from '../../core/memory/cache';
import { noteFault } from '../../core/workers/spawn';
import { isComposed } from '../../makers/cosmos/galaxy/scene/galaxy-spec';
import { paramsOf } from '../../session/galaxy/drawn';
import { tiered } from '../../session/galaxy/scene';
import type { ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import { designOf, lawsOfRecord } from '../../makers/cosmos/galaxy/laws/catalogue';
import { openGalaxyLaws } from '../../makers/cosmos/galaxy/laws/face';
import { keyOf } from '../../universe/rows';
import type { GalaxyAt } from '../../universe/address/index';
import { isAddress, type StarAt, type Vector3 } from '../../names/place/where';
import { galaxySeed, type StarPlace } from '../../universe/address';
import type { Sky } from '../../universe/catalogue';
import type { Moment } from '../../universe/time/clock';
import { momentAtEtaMpc } from '../../universe/ages/cosmic-time';
import { failed, succeeded } from '../../core/result';
import type { Answer } from '../../universe/address/faces';
import { NONE, oldestStar, type Common } from '../../universe/common';
import { cosmologyIn } from '../../universe/cosmology';
import { lawsAt, nowIn } from '../../universe/time/now';
import { timeLimitWords } from '../../universe/time/limit-words';
import type { Address, GalaxyRecord } from '../../universe/interface';

import { CellStars, StarField } from './field';
import { sharedField, CatalogueField, type PointCache } from './members';

export { StarField };
export class FarStars {
  private readonly fields = new BoundedMap<string, StarField>(3);
  private readonly cells = new BoundedMap<string, CellStars>(3);
  constructor(private readonly sky: Pick<Sky, 'recordNow'>, private readonly universe: number, private readonly how: Common = NONE,
    private readonly now = nowIn(how), private readonly moment?: Moment) {}

  open(g: Address): Answer<CatalogueField> {
    const field = this.model(g);
    if (!field.ok) return field;
    const tree = field.value.branches();
    return tree.ok ? field : tree;
  }

  point(g: Address, place: StarPlace, draw?: GalaxyDraw, cache?: PointCache) {
    const field = this.model(g, draw, cache?.record);
    if (!field.ok) return field;
    if (cache?.root && !draw && !isComposed(field.value.params)) field.value.onlyCells(cache.root.anchors);
    const star = field.value.lookup(place, cache);
    return star.ok ? succeeded({ star: star.value, unitPc: field.value.unitPc }) : star;
  }

  paramsOf(record: GalaxyRecord) {
    return paramsOf({ seed: this.universe, how: this.how }, record, this.now.eta, cosmologyIn(this.how));
  }

  ofCell(record: GalaxyRecord, place: StarPlace) {
    const key = keyOf(record.address);
    let stars = this.cells.get(key);
    if (!stars) this.cells.set(key, stars = new CellStars(this.paramsOf(record), galaxySeed(this.universe, record.address),
      oldestStar(lawsAt(this.how, this.now, cosmologyIn(this.how)))));
    return stars.star(place);
  }

  model(g: Address, draw?: GalaxyDraw, supplied = draw?.record): Answer<CatalogueField> {
    const key = keyOf(g), saved = this.fields.get(key);
    if (saved instanceof CatalogueField) {
      if (draw) saved.supply(draw);
      return succeeded(saved);
    }
    const record = supplied ? succeeded(supplied) : this.sky.recordNow(g, this.now.eta);
    if (!record.ok) return failed({ kind: 'nothing-there', address: key, what: record.error.message });
    const { address } = record.value;
    const law = cosmologyIn(this.how);
    const when = this.moment !== undefined ? succeeded(this.moment) :
      this.now.eta === nowIn(this.how, 0n, law).eta ? succeeded(0n) : momentAtEtaMpc(this.now.eta, this.how);
    if (!when.ok) return failed({ kind: 'outside-law', law: 'cosmology', says: timeLimitWords(when.error) });
    const name = keyOf(address), universe = { seed: this.universe, how: this.how }, design = designOf(universe, name);
    const params = draw?.ctx.params ?? paramsOf(universe, record.value, this.now.eta, law);
    const field = sharedField(params, galaxySeed(this.universe, address), oldestStar(lawsAt(this.how, this.now, law)), {
      seed: this.universe, galaxy: name, moment: when.value,
      laws: structure => design ? openGalaxyLaws(design, { structure }) : lawsOfRecord(this.universe, record.value, when.value, structure),
    }, draw);
    this.fields.set(key, field);
    return succeeded(field);
  }

  field(g: GalaxyAt, params?: ProceduralGalaxyParams): StarField | null {
    if (isAddress(g)) {
      const found = this.open(g);
      if (found.ok) return found.value;
      const error = found.error;
      noteFault(error.kind === 'nothing-there' ? error.what : error.kind, keyOf(g));
      return null;
    }
    if (!params) return null;
    return this.fields.getOrMake(JSON.stringify([g, params]), () =>
      new StarField(tiered({ ...params }, 'desktop_96k'), galaxySeed(this.universe, g), oldestStar(lawsAt(this.how, this.now))));
  }

  ring(g: GalaxyAt, at: Vector3, k: number, params?: ProceduralGalaxyParams): StarAt[] | null { return this.field(g, params)?.ring(at, k) ?? null; }
  star(g: Address, p: StarPlace): StarAt | null {
    const answer = this.point(g, p);
    return answer.ok ? answer.value.star : null;
  }
}

type StarCatalogue = Pick<Sky, 'recordNow'>;
const starFields = new WeakMap<StarCatalogue, { key: string; stars: FarStars }>();

export function resolveStar(
  place: { seed: number; moment: bigint; where: { galaxy: Address; star?: { seed: number; in: StarPlace } } },
  sky: StarCatalogue,
  how: Common,
) {
  const { galaxy, star } = place.where;
  if (!star) return null;
  const now = nowIn(how, place.moment);
  const key = JSON.stringify([place.seed, String(place.moment), how]);
  let field = starFields.get(sky);
  if (field?.key !== key) {
    field = { key, stars: new FarStars(sky, place.seed, how, now, place.moment) };
    starFields.set(sky, field);
  }
  const resolved = field.stars.star(galaxy, star.in);
  return resolved?.seed === star.seed ? resolved : null;
}
