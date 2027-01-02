import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { above, pack, parentBox, region } from '../../../../src/universe/address/field';
import { galaxiesOf } from '../../../../src/universe/census/causes';
import { child } from '../../../../src/universe/census/chance';
import { formation } from '../../../../src/universe/census/formation';
import { galaxy } from '../../../../src/universe/census/galaxy';
import { pathOf, sampleSpace, satellites } from '../../../../src/universe/census/population';
import { commonIn, cosmicSystemKey, NONE } from '../../../../src/universe/common';
import { cosmologyIn } from '../../../../src/universe/cosmology';
import { defaultCosmology } from '../../../../src/core/physics/cosmology';

const recipe = (key: 'hubbleOver100' | 'rippleStrength', value: number) => commonIn({ systems: { [cosmicSystemKey(key)]: value } });
const HOWS = [NONE, recipe('rippleStrength', 1.1), recipe('hubbleOver100', 0.55)];
const said = (v: unknown) => createHash('sha256').update(JSON.stringify(v, (_, x) => ArrayBuffer.isView(x) ? Array.from(x as unknown as number[]) : x)).digest('hex');
const causesUnder = (how: typeof NONE) => { const law = cosmologyIn(how); return law === defaultCosmology() ? galaxiesOf(how) : { ...galaxiesOf(how), cosmology: law.numbers }; };

it('grows one seed otherwise under three cosmologies, and the same again when asked again', () => {
  const n = child({ hi: 1, lo: 2 }, 3);
  const grown = HOWS.map(how => {
    const causes = causesUnder(how), law = cosmologyIn(how), t = law.ageGyr(0), path = pathOf(n, 2e12, 0, causes);
    return { galaxy: galaxy({ name: n, path, t }), births: formation({ name: n, path, t }).births, satellites: satellites(n, path, t, 1e10).length, sky: sampleSpace(0, 20, 5, 10, 14, false, causes) };
  });
  expect(new Set(grown.map(said)).size).toBe(3);
  expect(said(galaxy({ name: n, path: pathOf(n, 2e12, 0, causesUnder(HOWS[1]!)), t: cosmologyIn(HOWS[1]!).ageGyr(0) }))).toBe(said(grown[1]!.galaxy));
  expect(said(galaxy({ name: n, path: pathOf(n, 2e12, 0, causesUnder(NONE)), t: defaultCosmology().ageGyr(0) }))).toBe(said(grown[0]!.galaxy));
});

it('ripples one seed otherwise under three cosmologies', () => {
  const lo: [number, number, number] = [3, -5, 7], p = parentBox(lo, 24);
  const under = (how: typeof NONE) => { const law = cosmologyIn(how), up = above(11, 7, p.lo, p.n, law); return pack(region(11, 8, lo, 24, up, true, law).total, lo, 24, lo, 24); };
  const [usual, strong, slow] = HOWS.map(under);
  expect(new Set([usual, strong, slow].map(said)).size).toBe(3);
  const unsaid = pack(region(11, 8, lo, 24, above(11, 7, p.lo, p.n), true).total, lo, 24, lo, 24);
  expect(said(unsaid)).toBe(said(usual));
  const rms = (f: typeof usual) => Math.sqrt(f!.data[0]!.reduce((s, v) => s + (v * f!.scale[0]!) ** 2, 0) / f!.data[0]!.length);
  expect(rms(strong) / rms(usual)).toBeCloseTo(1.1 / defaultCosmology().numbers.rippleStrength, 2);
});
