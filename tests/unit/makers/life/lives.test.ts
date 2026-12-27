/** What the search says of life on a world (universe/catalogue/lives.ts), beside the world itself, grown. */
import { describe, expect, it, vi } from 'vitest';
import { landOf, taken } from '../../../../src/makers/alien/wild/claim';
import { closure } from '../../../../src/makers/flora/sites/causes/cause';
import { causeFor, companyOf, growthOf } from '../../../../src/makers/flora/sites/grown';
import { wildOn } from '../../../../src/kinds/alien-wild/index';
import { herb } from '../../../../src/kinds/herb/index';
import { faceOf } from '../../../../src/core/math/cube';
import { livingPlanet, plantsOn } from '../../../../src/kinds/planet/living/of-body';
import { globeOf } from '../../../../src/kinds/planet/living/ground/relief';
import { placed, systemFrame } from '../../../../src/engine/worlds/system/index';
import { sceneFrame } from '../../../../src/universe/time/scene-frames';
import * as common from '../../../../src/universe/common';
import { NONE, withLife, type Common } from '../../../../src/universe/common';
import { GROUPS, LIFE_KEYS, LIFE_WORDS, lifeOn, needs, type Life } from '../../../../src/universe/catalogue/lives';
import { outward } from '../../../../src/engine/worlds/system/index';
import { makeSystem } from '../../../../src/universe/systems/make';
import { places } from '../../../../src/universe/systems/orbits/orbit';
import type { Body, Spec, StarSystem, V3 } from '../../../../src/universe/systems/record';

const ALL: Common = { imagined: 1, peoples: 1 }, SOME: Common = { imagined: .4, peoples: .5 };
const specs: Spec[] = Array.from({ length: 3000 }, (_, i) => ({ seed: 52000 + i, mass: 1, light: [.02, .1, .4, 1, 2][i % 5]!, age: 1 + i % 10, metals: 0, crowd: 8 })), systems = specs.map(makeSystem);
const told = (how: Common) => systems.flatMap(s => s.bodies.flatMap(b => { const life = lifeOn(s, b, how); return life ? [{ s, b, life }] : []; }));
/** What the engine puts into the scene for an eye four radii off. */
function sceneAt(s: StarSystem, b: Body) { const p = outward(s)(places(s, 0n).get(b.id)!), eye: V3 = [p[0] + 4 * b.radius, p[1], p[2]]; return placed(s, systemFrame(s, sceneFrame(1), [1, 1, 1]), 0n, eye); }
/** Lets the runner's own messages through between long pieces of work. */
const breath = () => new Promise<void>(r => setImmediate(r));
const every = <T>(l: readonly T[], n: number) => l.filter((_, i) => i % Math.max(1, Math.floor(l.length / n)) === 0).slice(0, n);

describe('what lives where', () => {
  it('is what the engine puts there, for worlds with and without', () => {
    for (const how of [NONE, SOME, ALL]) {
      const sea = systems.flatMap(s => s.bodies.filter(b => b.make === 'sea' || b.make === 'rock' && b.warmth > 240 && b.warmth < 330).map(b => ({ s, b }))); let yes = 0;
      for (const { s, b } of every(sea, 150)) {
        const own = withLife(s, how), at = own.bodies.find(x => x.id === b.id)!, life = lifeOn(s, b, how), ball = sceneAt(own, at).spheres.find(x => x.id === b.id)!;
        if (life?.ordinary) expect(herb.wanted!({ spheres: [ball] } as never), b.id).toBeTruthy(); else if (herb.wanted!({ spheres: [ball] } as never)) expect(plantsOn(livingPlanet(own, at)).green).toBe(false); expect(!!life?.imagined).toBe(!!wildOn(ball.land)); if (life?.ordinary) yes++;
        const laid = (sceneAt(own, at).laid ?? []).filter(l => l.body === b.id), has = (k: string) => laid.some(l => l.kind === k); expect(!!life?.peoples?.includes('stations')).toBe(has('space-station')); expect(!!life?.peoples?.includes('ships')).toBe(has('space-ship'));
      }
      expect(yes).toBeGreaterThan(10);
    }
  }, 240000);
  // A hundred worlds, ten to a test. The same 2000 places are looked at on each, scattered, not from the ice of one pole to the other.
  const hundred = every(told(ALL).filter(x => x.life.ordinary), 100), thinAll: string[] = [];
  for (let ten = 0; ten < 10; ten++) it(`worlds that were found, grown, ${ten * 10 + 1} to ${ten * 10 + 10} of a hundred: green ground on each, and on it what was named`, async () => {
    const found = hundred.slice(ten * 10, ten * 10 + 10); expect(found).toHaveLength(10); const sure = (life: Life, w: 'plants' | 'forests') => !!life.ordinary?.includes(w) && !life.may?.includes(w), treeless: string[] = [], thin: string[] = [], bare: string[] = [];
    for (const { s, b, life } of found) {
      const own = withLife(s, ALL), at = own.bodies.find(x => x.id === b.id)!, p = livingPlanet(own, at), g = growthOf({ planet: p, radiusM: b.radius, globe: globeOf(p, b.radius), grown: true }), land = landOf(p.imagined, p, p.past!.star); expect(life.land).toBe(land?.name); expect(!!life.imagined).toBe(!!land);
      let green = 0, held = 0, woods = 0;
      for (let k = 0; k < 2000 && !(green && (held || !land) && (woods || !sure(life, 'forests'))); k++) {
        if (k % 50 === 0) await breath();
        const j = k * 787 % 2000, z = 1 - (2 * j + 1) / 2000, r = Math.sqrt(1 - z * z), a = j * 2.399963, d = [r * Math.cos(a), r * Math.sin(a), z] as [number, number, number], f = faceOf([...d]), [x, y] = g.causes.onFace(f.face, f.u, f.v), h = g.causes.at(f.face, x, y); if (h.bank < 0 || h.h < 0) continue;
        if (h.grass > .1) green++; if (land && taken(land, h, d) > .1) held++; if (!woods && h.whole * (1 - h.snow) > .5 && h.soil > .1 && g.steps(f.face, x, y, h).reduce((c, { step, share }) => c + (companyOf(step, g.home).kinds.length ? share * closure(causeFor(step)) : 0), 0) > .3) woods++;
      }
      const name = `${s.spec.seed} ${b.id}`; if (!green && sure(life, 'plants')) bare.push(name); if (!woods && sure(life, 'forests')) treeless.push(name); if (land && !held) thin.push(`${name} ${land.name}`);
    }
    console.log('BARE', bare.length, bare.join('; '), 'TREELESS', treeless.join('; '), 'THIN', thin.length, thin.join('; ')); expect(bare).toEqual([]); expect(treeless).toEqual([]); thinAll.push(...thin); expect(thinAll.length, 'may only fall: ticket lands-fit').toBeLessThanOrEqual(18);
  }, 1200000);
  it('is the same however often and in whatever order it is asked, and leaves the record alone', () => {
    const s = systems.find(q => q.bodies.some(b => lifeOn(q, b, ALL)?.imagined))!, before = JSON.stringify(s), a = s.bodies.map(b => JSON.stringify(lifeOn(s, b, ALL))); s.bodies.forEach(b => lifeOn(s, b, NONE)); expect([...s.bodies].reverse().map(b => JSON.stringify(lifeOn(s, b, ALL))).reverse()).toEqual(a); expect(JSON.stringify(s)).toBe(before);
    for (const b of s.bodies) { expect(lifeOn(s, b, NONE)?.imagined).toBeUndefined(); expect(lifeOn(s, b, NONE)?.peoples).toBeUndefined(); expect(lifeOn(s, b, NONE)?.ordinary).toEqual(lifeOn(s, b, ALL)?.ordinary); }
  });
  it('marks locked ocean worlds whose small warm cap may lie in the sea as uncertain rather than sure', () => {
    for (const [seed, id] of [[52694, 'B2'], [53808, 'B6']] as const) {
      const s = systems[seed - 52000]!, b = s.bodies.find(x => x.id === id)!;
      const p = livingPlanet(withLife(s, ALL), b), life = lifeOn(s, b, ALL)!;
      expect(p.still).toBe(true);
      expect(p.water).toBeGreaterThan(0.9);
      expect(plantsOn(p)).toEqual({ green: 'may', woods: 'may' });
      expect(life.may).toEqual(expect.arrayContaining(['plants', 'forests']));
    }
  });
});
describe('the words', () => {
  it('that are said are those with a maker, and the page is told which setting one wants', () => {
    for (const x of told(ALL)) for (const g of GROUPS) for (const w of x.life[g] ?? []) expect(LIFE_WORDS[w].answered as readonly string[]).toContain(g);
    for (const k of LIFE_KEYS) { expect(LIFE_WORDS[k].label).not.toBe(''); for (const g of LIFE_WORDS[k].answered) expect(LIFE_WORDS[k].of as readonly string[]).toContain(g); }
    expect(needs('plants', NONE)).toBeNull(); expect(needs('fungi', NONE)).toBe('imagined'); expect(needs('stations', { imagined: 1, peoples: 0 })).toBe('peoples'); expect(needs('ships', SOME)).toBeNull(); expect(needs('animals', NONE)).toBeNull();
  });
  it('ask for the carriers only once per system across all its bodies', () => {
    const fresh = specs.map(makeSystem);
    const carriers = vi.spyOn(common, 'withLife');
    try {
      let worlds = 0;
      for (const s of fresh) {
        for (const b of s.bodies) if (lifeOn(s, b, ALL)) worlds++;
        expect(carriers).toHaveBeenCalledTimes(1);
        carriers.mockClear();
      }
      expect(worlds).toBeGreaterThan(0);
    } finally { carriers.mockRestore(); }
  });
});
