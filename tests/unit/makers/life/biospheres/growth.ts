import { describe, expect, it } from 'vitest';
import { taken } from '../../../../../src/makers/life/alien/vegetation/claim';
import { closure } from '../../../../../src/makers/life/flora/sites/causes/cause';
import { causeFor, companyOf, growthOf } from '../../../../../src/makers/life/flora/sites/grown';
import { faceOf } from '../../../../../src/core/math/geometry/cube';
import { livingPlanet } from '../../../../../src/makers/land/planet-sites/living/of-body';
import { globeOf } from '../../../../../src/makers/land/planet-sites/living/ground/relief';
import { withLife } from '../../../../../src/universe/common';
import type { Life } from '../../../../../src/search/catalogue/lives';
import { ALL, every, systemsOf, told } from './sample';

const breath = () => new Promise<void>(r => setImmediate(r));

export function growWorlds(first: number, last: number): void {
  describe('what lives where', () => {
    it(`worlds that were found, grown, ${first} to ${last} of a hundred: green ground on each, and on it what was named`, async ({ task }) => {
      const hundred = every(told(systemsOf()).filter(x => x.life.ordinary), 100);
      expect(hundred).toHaveLength(100);
      const found = hundred.slice(first - 1, last);
      expect(found).toHaveLength(last - first + 1);
      const sure = (life: Life, w: 'plants' | 'forests') => !!life.ordinary?.includes(w) && !life.may?.includes(w);
      const treeless: string[] = [], thin: string[] = [], bare: string[] = [];
      for (const { s, b, life } of found) {
        const own = withLife(s, ALL), at = own.bodies.find(x => x.id === b.id)!, p = livingPlanet(own, at), g = growthOf({ planet: p, radiusM: b.radius, globe: globeOf(p, b.radius), grown: true }), land = g.alien; expect(life.land).toBe(land?.name); expect(!!life.imagined).toBe(!!land);
        let green = 0, held = 0, woods = 0;
        for (let k = 0; k < 2000 && !(green && (held || !land) && (woods || !sure(life, 'forests'))); k++) {
          if (k % 50 === 0) await breath();
          const j = k * 787 % 2000, z = 1 - (2 * j + 1) / 2000, r = Math.sqrt(1 - z * z), a = j * 2.399963, d = [r * Math.cos(a), r * Math.sin(a), z] as [number, number, number], f = faceOf([...d]), [x, y] = g.causes.onFace(f.face, f.u, f.v), h = g.causes.at(f.face, x, y); if (h.bank < 0 || h.h < 0) continue;
          if (h.grass > .1) green++; if (land && taken(land, h, d) > .1) held++; if (!woods && h.whole * (1 - h.snow) > .5 && h.soil > .1 && g.steps(f.face, x, y, h).reduce((c, { step, share }) => c + (companyOf(step, g.home).kinds.length ? share * closure(causeFor(step)) : 0), 0) > .3) woods++;
        }
        const name = `${s.spec.seed} ${b.id}`; if (!green && sure(life, 'plants')) bare.push(name); if (!woods && sure(life, 'forests')) treeless.push(name); if (land && !held) thin.push(`${name} ${land.name}`);
      }
      expect(bare).toEqual([]);
      expect(treeless).toEqual([]);
      Object.assign(task.meta, { worlds: { first, last, thin } });
    }, 1200000);
  });
}
