import { noteFault } from '../../core/workers/spawn';
import { galaxyScene, tiered } from '../../session/galaxy/scene';
import { generateProceduralSplats } from '../../makers/cosmos/galaxy/presets/procedural/index';
import { isComposed } from '../../makers/cosmos/galaxy/scene/galaxy-spec';
import { CameraStarfieldRefiner } from '../../makers/cosmos/galaxy/subsystems/stars/camera-starfield';
import type { GalaxyStructureContext } from '../../makers/cosmos/galaxy/subsystems/galaxy-field';
import { RADIATIVE_SPLAT_3D_FLOATS as N, Word, type ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import type { Galaxy } from '../../universe/census/galaxy';
import type { GalaxyAt } from '../../universe/address/index';
import { compareStars, isAddress, type StarAt, type Vector3 } from '../../names/place/where';
import { vtCellSize } from '../../universe/web/lattice';
import { deadBeside, held, starOf } from '../../session/galaxy/star';
import { DEAD, drawnSeed, galaxySeed, wordOf, type StarPlace } from '../../universe/address';
import type { Sky } from '../../universe/catalogue';
import { NONE, oldestStar, type Common } from '../../universe/common';
import { lawsAt, nowIn } from '../../universe/time/now';
import type { Address } from '../../universe/interface';

export class StarField {
  private readonly refiner = new CameraStarfieldRefiner(); private readonly bright: Float32Array; readonly ctx: GalaxyStructureContext;
  constructor(params: ProceduralGalaxyParams, private readonly galaxy: number, private readonly oldest = Infinity) {
    const data = generateProceduralSplats(params); this.ctx = data.structureCtx;
    this.bright = this.refiner.setModel('far', this.ctx, data.resolvedStarLum1e6LsunR).baseStars;
  }
  ring(at: Vector3, k: number): StarAt[] {
    const out: StarAt[] = [], add = (s: StarAt & { in: StarPlace }) => { if (s.light > 0) out.push(s); const d = deadBeside(this.galaxy, s, this.oldest, this.ctx); if (d?.light) out.push(d); };
    for (let level = SINGLE; level <= SMALLEST; level++) {
      const wide = vtCellSize(level), [a, b, c] = at.map(v => Math.floor(v / wide)) as Vector3;
      for (let x = -k; x <= k; x++) for (let y = -k; y <= k; y++) for (let z = -k; z <= k; z += Math.abs(x) === k || Math.abs(y) === k || !k ? 1 : 2 * k) {
        const block = this.refiner.cell(level, a + x, b + y, c + z), words = new Uint32Array(block.buffer, block.byteOffset, block.length);
        for (let o = 0; o + N <= block.length; o += N) add(starOf(this.galaxy, this.ctx, held(block, words, o)));
      }
    }
    const far = (s: StarAt) => Math.hypot(...s.at.map((v, i) => v - at[i]!)); return out.map(s => [far(s), s] as const).sort((p, q) => p[0] - q[0] || p[1].seed - q[1].seed || compareStars(p[1], q[1])).map(p => p[1]);
  }
  star(p: StarPlace): StarAt | null {
    if (p[4] >= DEAD && p[0]) {
      const of = this.member([p[0], p[1], p[2], p[3], p[4] - DEAD]);
      return of ? deadBeside(this.galaxy, of, this.oldest, this.ctx) : null;
    }
    const s = this.member(p);
    return s && s.light > 0 ? s : null;
  }
  private member(p: StarPlace) {
    const block = p[0] ? this.refiner.cell(p[0], p[1], p[2], p[3]) : this.bright, words = new Uint32Array(block.buffer, block.byteOffset, block.length), word = wordOf(p);
    for (let o = 0; o + N <= block.length; o += N) if (words[o + Word.seed_id] === word) {
      const s = starOf(this.galaxy, this.ctx, held(block, words, o));
      if (s.in.every((x, i) => x === p[i])) return s;
    }
    return null;
  }
}
const SINGLE = 6, SMALLEST = 15;
export class FarStars {
  private readonly fields = new Map<string, StarField | null>();
  constructor(private readonly sky: Pick<Sky, 'recordNow'>, private readonly universe: number, private readonly how: Common = NONE, private readonly now = nowIn(how)) {}
  field(g: GalaxyAt, params?: ProceduralGalaxyParams): StarField | null {
    const key = JSON.stringify([g, params ?? null]); let f = this.fields.get(key);
    if (f === undefined) {
      const record = isAddress(g) ? this.sky.recordNow(g, this.now.eta) : undefined;
      if (record && !record.ok) { noteFault(record.error.message, key); return null; }
      const p = record ? galaxyScene(record.value.galaxy as Galaxy, drawnSeed(this.universe, record.value.address), undefined, this.now.eta) : params ? tiered(params, 'desktop_96k') : null;
      f = !p || isComposed(p) ? null : new StarField(p, galaxySeed(this.universe, g), oldestStar(lawsAt(this.how, this.now)));
      if (this.fields.size > 2) this.fields.delete(this.fields.keys().next().value!);
      this.fields.set(key, f);
    }
    return f;
  }
  ring(g: GalaxyAt, at: Vector3, k: number, params?: ProceduralGalaxyParams): StarAt[] | null { return this.field(g, params)?.ring(at, k) ?? null; }
  star(g: Address, p: StarPlace): StarAt | null { return this.field(g)?.star(p) ?? null; }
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
  const key = JSON.stringify([place.seed, now.eta, how]);
  let field = starFields.get(sky);
  if (field?.key !== key) {
    field = { key, stars: new FarStars(sky, place.seed, how, now) };
    starFields.set(sky, field);
  }
  const resolved = field.stars.star(galaxy, star.in);
  return resolved?.seed === star.seed ? resolved : null;
}
