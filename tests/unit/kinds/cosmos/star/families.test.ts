import { expect, it } from 'vitest';
import { WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { STAR_FLAG_CORONA_WHITE, STAR_FLAG_FEEDING, STAR_FLAG_GAS, STAR_FLAG_GIANT, STAR_FLAG_HALPHA, STAR_FLAG_NEUTRON, STAR_FLAG_PULSAR_WEB, STAR_FLAG_STAR_LIFE, STAR_FLAG_SUN } from '../../../../../src/kinds/cosmos/star/picture/pack';
import { starComposeCode, starFamilies } from '../../../../../src/kinds/cosmos/star/picture/shader-code';

const SEEN = { none: 0, sun: STAR_FLAG_SUN, line: STAR_FLAG_SUN | STAR_FLAG_HALPHA, corona: STAR_FLAG_SUN | STAR_FLAG_CORONA_WHITE, life: STAR_FLAG_STAR_LIFE,
  giant: STAR_FLAG_GIANT, gas: STAR_FLAG_GAS, neutron: STAR_FLAG_NEUTRON, web: STAR_FLAG_NEUTRON | STAR_FLAG_PULSAR_WEB, feeding: STAR_FLAG_FEEDING };
const BUILT_IN = /^(?:if|for|while|switch|return|fn|vec[234][fui]?|mat\dx\d[f]?|f32|i32|u32|bool|array|select|bitcast|texture\w+|atomic\w+|unpack\w+|pack\w+|abs|min|max|clamp|mix|sin|cos|tan|asin|acos|atan2?|sinh|cosh|tanh|asinh|exp2?|log2?|pow|sqrt|inverseSqrt|floor|ceil|round|trunc|fract|sign|step|smoothstep|length|distance|dot|cross|normalize|reflect|any|all|count\w+|first\w+|saturate|transpose|determinant|binding|group|workgroup_size|builtin|location|modf|fma|const_assert|case)$/;

it.each(Object.entries(SEEN))('has every law that %s calls, and each law once', (_, flags) => {
  const code = starComposeCode(starFamilies(flags)).replace(/\/\/.*/g, '');
  const made = [...code.matchAll(/\b(?:fn|struct)\s+(\w+)/g)].map(match => match[1]!);
  expect(made.filter((name, i) => made.indexOf(name) !== i)).toEqual([]);
  const called = new Set([...code.matchAll(/(?<![.@\w])([a-zA-Z_]\w*)\s*\(/g)].map(match => match[1]!));
  expect([...called].filter(name => !made.includes(name) && !BUILT_IN.test(name))).toEqual([]);
  expect(new WgslReflect(code).entry.compute.map(({ name }) => name)).toEqual(['composeStars']);
});

it('leaves the laws of other stars out of a picture that does not show them', () => {
  expect(starFamilies(STAR_FLAG_GAS)).toEqual(['gas']);
  expect(starFamilies(STAR_FLAG_STAR_LIFE)).toEqual(['sun', 'life']);
  expect(starComposeCode(starFamilies(STAR_FLAG_GAS)).length).toBeLessThan(0.5 * starComposeCode().length);
});
