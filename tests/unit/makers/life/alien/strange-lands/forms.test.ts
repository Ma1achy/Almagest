import { describe, expect, it } from 'vitest';
import { FORMS, formOf, strengthOf, type FormName } from '../../../../../../src/makers/life/alien/strange-lands/forms';
import { strangeLandsFace, strangeLandsOf } from '../../../../../../src/makers/life/alien/strange-lands/gives';
import { strangeWorld, USUAL_RECIPE } from '../../../../../../src/makers/life/alien/strange-lands/record';
import { shapeOf } from '../../../../../../src/makers/life/alien/strange-lands/shapes';
import { selfHeightM, selfSpanM } from '../../../../../../src/core/physics/dynamics/span';

const LIVING = { imaginedLife: true, hangingIslands: false }, ALL = { imaginedLife: true, hangingIslands: true };
const seeds = Array.from({ length: 120 }, (_, i) => i + 1);

describe('seeded strange lands', () => {
  it('answer the same for the same seed and recipe', () => {
    for (const s of seeds.slice(0, 20)) expect(strangeLandsOf(s, ALL)).toEqual(strangeLandsOf(s, ALL));
  });
  it('grow nothing imagined and hang nothing unless the recipe asks', () => {
    const imagined: FormName[] = ['fungus-wood', 'glow', 'buttress-forest', 'herds', 'flyers', 'hanging-isles'];
    for (const s of seeds) for (const form of imagined) expect(formOf(strangeWorld(s, USUAL_RECIPE), form).grows, `${s} ${form}`).toBe(false);
  });
  it('differ only by the optional rule when it is on', () => {
    for (const s of seeds.slice(0, 40)) {
      const without = strangeWorld(s, LIVING), withIsles = strangeWorld(s, ALL);
      expect({ ...withIsles, field: 0, imaginedLand: false }).toEqual(without);
    }
  });
  it('give each form at least once, and say why it grew or did not', () => {
    const grown = new Set<string>();
    for (const s of seeds) for (const f of strangeLandsOf(s, ALL).forms) {
      expect(f.why.length, `${s} ${f.form}`).toBeGreaterThan(0);
      for (const [k, v] of Object.entries(f.numbers)) expect(Number.isFinite(v), `${s} ${f.form} ${k}`).toBe(true);
      if (f.grows) grown.add(f.form);
    }
    expect([...grown].sort()).toEqual([...FORMS].sort());
  });
  it('keep towers under the height at which their rock crushes', () => {
    for (const s of seeds) {
      const w = strangeWorld(s), f = formOf(w, 'sea-stacks');
      if (!f.grows) continue;
      const rock = strengthOf(w.rock);
      expect(f.numbers.heightM).toBeLessThan(selfHeightM(rock.pushPa, rock.densityKgM3, w.g));
    }
  });
  it('span further on a lighter world and in stronger rock', () => {
    expect(selfSpanM(9e6, 2710, 5, 10)).toBeGreaterThan(selfSpanM(9e6, 2710, 10, 10));
    expect(selfSpanM(18e6, 2710, 10, 10)).toBeGreaterThan(selfSpanM(9e6, 2710, 10, 10));
    expect(selfSpanM(9e6, 2710, 9.81, 10)).toBeCloseTo(Math.sqrt(4 * 10 * 9e6 / (3 * 2710 * 9.81)), 9);
  });
  it('make a mesh of every form that grows, finer when nearer', () => {
    const want = new Set<FormName>(FORMS.filter(f => f !== 'sky-giant'));
    for (const s of seeds) {
      if (!want.size) break;
      const w = strangeWorld(s, ALL);
      for (const form of [...want]) {
        if (!formOf(w, form).grows) continue;
        const near = shapeOf(w, form, 0, 1), far = shapeOf(w, form, 0, 0);
        if (!near.ok || !far.ok) continue;
        expect(far.value.nt, `${s} ${form}`).toBeGreaterThan(0);
        expect(near.value.nt, `${s} ${form}`).toBeGreaterThanOrEqual(far.value.nt);
        want.delete(form);
      }
    }
    expect([...want]).toEqual([]);
  });
  it('says why there is no mesh of what did not grow', () => {
    const r = shapeOf(strangeWorld(1, USUAL_RECIPE), 'herds', 0, 0);
    expect(!r.ok && r.error.kind).toBe('not-grown');
  });
  it('answers its face alike at every date', async () => {
    const face = strangeLandsFace(9, LIVING), address = 'a' as never;
    const one = await face.of({ address, moment: 0n as never }), two = await face.of({ address, moment: 10n as never });
    expect(one).toEqual(two);
  });
});
