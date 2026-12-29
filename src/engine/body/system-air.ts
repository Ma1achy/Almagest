import { airOf as livingAir, molar, rayleigh } from '../../kinds/planet/living/record';
import { livingPlanet } from '../../kinds/planet/living/of-body';
import { gravity, type Body, type StarSystem } from '../../universe/systems/record';
import { thinAir, type Air } from './air';

const airs = new WeakMap<Body, Air>();

export function airOf(system: StarSystem, body: Body): Air | undefined {
  const saved = airs.get(body);
  if (saved) return saved;
  const { air, warmth, make, mix } = body;
  let result: Air;
  if (make === 'cloud') {
    // source: body pass cloud deck, tables valid below two bars
    result = { ...thinAir, pressurePa: 1.9e5, temperatureK: Math.max(300, warmth), molarKg: .044,
      dust: { ...thinAir.dust, depth: 3, radiusUm: 1 } };
  } else {
    if (!(air > 50 && air < 2e5) || make !== 'rock' && make !== 'sea' && make !== 'ice') return;
    if (make === 'ice' && warmth < 150) {
      // source: body pass haze column relative to Titan
      const cold = livingAir(livingPlanet(system, body))!;
      const depth = Number((3 * Math.min(1.5, air / gravity(body) / (1.467e5 / 1.352))).toPrecision(3));
      result = { ...cold, dust: { ...cold.dust, depth } };
    } else {
      // source: body pass dust law and optical constants of preset worlds
      result = air < 5000
        ? { ...thinAir, pressurePa: air, temperatureK: Math.max(120, warmth), dust: { ...thinAir.dust, depth: .4 * Math.min(1, air / 700) } }
        : { ...thinAir, pressurePa: air, temperatureK: Math.max(120, warmth), molarKg: .029, rayleighM2: 4.6e-31,
          dust: { ...thinAir.dust, depth: .06, radiusUm: .5 } };
    }
  }
  if (mix) {
    result.molarKg = molar(mix.gases);
    result.rayleighM2 = rayleigh(mix.gases);
  }
  airs.set(body, result);
  return result;
}
