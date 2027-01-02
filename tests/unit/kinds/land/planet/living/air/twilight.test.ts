import { expect, it } from 'vitest';
import type { Vector3 } from '../../../../../../../src/core/math/vec';
import { skyBandsUm, skyRgb } from '../../../../../../../src/engine/render/light/sky/bands';
import { airMaterial, skyProfile } from '../../../../../../../src/engine/render/volume/air/profile';
import { keepAirSteps, transport, transportProgram } from '../../../../../../../src/kinds/land/planet/living/air/transport';
import { ozoneShareAt } from '../../../../../../../src/makers/land/planet-sites/living/gas';
import { WORLDS, type Planet } from '../../../../../../../src/makers/land/planet-sites/living/record';
import { valueOf } from '../../../../../names/value';

const EARTH: Planet = { ...WORLDS.wet, gravity: 9.80665, gases: { o2: .20946, ar: .00934, co2: .00042 } }, RAYS = 600, radiusRad = .00465;
// source: Thekaekara 1973 (ASTM E490), W/m2/um at the four bands
const fluxWm2Um = [1660, 2010, 1850, 1680];
const clear = { data: new Float32Array(36), width: 2, layers: 2, cellM: 500, layerM: 500, sea: false, ice: false, rain: false };
// Rays that each stand for the same share of the light on level ground, and the last straight up
const ways = Float32Array.from({ length: 3 * (RAYS + 1) }, (_, i) => {
  const ray = Math.floor(i / 3), up = ray === RAYS ? 1 : Math.sqrt((ray + .5) / RAYS), turn = ray * 2.399963, flat = Math.sqrt(1 - up * up);
  return [flat * Math.cos(turn), flat * Math.sin(turn), up][i % 3]!;
});

const sinOf = (degrees: number) => Math.sin(degrees * Math.PI / 180);

async function duskOver(haze: number, latitudeDeg: number) {
  const program = valueOf(await transportProgram()), world = { ...EARTH, haze }, profile = skyProfile(world, airMaterial(world)!, { radiusM: 6.371e6, radiusRad, fluxWm2Um, albedo: [.05, .08, .12, .14], oxygenCdM2: 0, inland: 1, ozone: ozoneShareAt(sinOf(latitudeDeg)) });
  const keeping = keepAirSteps({ profile, radiusRad });
  let step = await keeping.next();
  while (!step.done) step = await keeping.next();
  const words = valueOf(step.value) as Float32Array;
  return (degrees: number) => {
    const up = sinOf(degrees), lamps = [{ id: 'sun', eastNorthUp: [0, Math.sqrt(1 - up * up), up] as Vector3, radiusRad, reflected: false, fluxWm2Um }];
    const { radianceWm2SrUm } = valueOf(valueOf(transport(program, profile, lamps, clear, 2, 1, [0, 0, 0, 0], { solved: [{ words, share: 1 }], drop: new Float32Array(4100).fill(1) })).rays(ways, 1e-4));
    const cdM2 = Array.from({ length: RAYS + 1 }, (_, ray) => [.2126, .7152, .0722].reduce((sum, share, c) => sum + share * skyBandsUm.reduce((all, _um, b) => all + skyRgb[b]![c]! * radianceWm2SrUm[4 * ray + b]!, 0), 0));
    return { zenith: cdM2[RAYS]!, groundLux: Math.PI / RAYS * cdM2.slice(0, RAYS).reduce((a, b) => a + b, 0) };
  };
}

it('darkens straight up through dusk as the clean sky over Paranal does', async () => {
  const skyAt = await duskOver(.05, -24.6);
  // source: Patat et al. 2006, A&A 455, 385, table 1, V straight up over Paranal: 11.84 + 1.518 d - .057 d^2 mag/arcsec2, d degrees past 5 under the horizon; 12.6 mag is 1 cd/m2. Their night-to-night spread is .18 mag
  for (const [degrees, real] of [[-5, 2.01], [-6, .524], [-9, .0174]] as const) {
    const { zenith } = skyAt(degrees);
    expect(zenith / real, `straight up, ${degrees} degrees`).toBeGreaterThan(1 / 1.35);
    expect(zenith / real, `straight up, ${degrees} degrees`).toBeLessThan(1.35);
  }
}, 180_000);

it('lights level ground through dusk nearly as it was measured to', async () => {
  const skyAt = await duskOver(.1, 39);
  // source: Janiczek and DeYoung 1987, USNO Circular 171, light on level ground under a clear sky, lux
  for (const [degrees, real] of [[-3, 66.4], [-5, 8.65], [-6, 2.99], [-9, .116]] as const) {
    const { groundLux } = skyAt(degrees);
    expect(groundLux / real, `on the ground, ${degrees} degrees`).toBeGreaterThan(1 / 1.35);
    expect(groundLux / real, `on the ground, ${degrees} degrees`).toBeLessThan(degrees < -4 ? 1.35 : 1.7);
  }
}, 180_000);
