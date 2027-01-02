import { lookedAt, lookNumbers, meterNumbers } from '../../../../../src/engine/render/camera/developed/numbers';
import { besideLook, lookIn, worldMeter } from '../../../../../src/engine/render/camera/meter/scene-exposure';
import { lookFor } from '../../../../../src/engine/render/camera/graph/looks';
import type { WorldSeen } from '../../../../../src/engine/render/camera/meter/world-seen';
import { radiance } from '../../../../../src/core/physics/light/planck';
import { channelBands } from '../../../../../src/makers/cosmos/galaxy/spectrum/spectra';
import { designNamed } from '../../../../../src/session/worlds/design';
import { present } from '../../../names/present';
import { H, histogram, step, W, type Patch } from './meter/planet';
import type { Pixel } from './world-film';

const signature = lookedAt(undefined, 'signature'), chosen = lookedAt(undefined, 'world');
// source: a view of a world whose meter is read, and not one exposed by the card held at its place
const { exposed: _held, ...scene } = present(designNamed('kind-spring-air') ?? null).scene;
const bands = { channels: channelBands(signature.obs), z: 0 };

export const REFLECTS = { white: [1, 1, 1], ochre: [.42, .3, .1], cream: [.72, .66, .5], ice: [.78, .84, .9], pool: [.05, .12, .2], shade: [.012, .014, .02], deep: [1e-5, 1e-5, 2e-5] } as const;

export function seenAt(share: number, obs = signature.obs, ground = 0): WorldSeen {
  const beside = besideLook(scene, obs, bands), own = lookIn(scene, obs, bands, lookFor(obs));
  return { own, beside, share, ground, mean: .12, sunUp: .8, system: true, meter: worldMeter(scene, beside ?? own, bands) };
}
// source: Planck's law through the cones of the look, the sun of the scene over a white card in light units of the meter
function card(level: number): number[] {
  const kelvin = present(scene.spheres.find(({ albedo }) => albedo === undefined) ?? null).temperatureK;
  const light = bands.channels.map(row => row.reduce((sum, [um, w]) => sum + w * radiance(kelvin, um, 0), 0)), mean = light.reduce((sum, x) => sum + x, 0) / 3;
  return light.map(x => x / mean * level);
}

// source: e0d9805e3 looks, the meter of the planet-surfaces film: key .6 at the 95th percentile of what is lit
const OLD_METER = [.95, .6, 3] as const;

export function worldCases(program = 2, ground = 0, old = false) {
  const sunlit = seenAt(1).meter[0];
  const cases = [['sunlit', 1, 1, 'signature'], ['small in the sky', .1, 1, 'signature'], ['half a world', .5, 1, 'signature'], ['far off', 0, 1, 'signature'], ['night', 1, 2e-7, 'signature'], ['dusk', 1, 4e-5, 'signature'], ['chosen', 0, 1, 'world']] as const;
  return cases.map(([name, share, strength, id]) => {
    const { obs, look } = id === 'world' ? chosen : signature, now = seenAt(share, obs, ground), seen = old ? { ...now, meter: [now.meter[0], ...OLD_METER] as const } : now, white = sunlit * strength;
    const patches: Patch[] = [[.1, white * .02], [.2, white * .1], [.3, white * .2], [.25, white * .3], [.05, white * .7], [.1, 0]];
    const numbers = meterNumbers(obs, W, H, { seen });
    numbers[0] = program;
    const pixels: Pixel[] = Object.values(REFLECTS).flatMap(row => [[240, 135], [3, 5]].map(([x, y]) => ({ light: card(white).map((v, c) => v * row[c]!), at: [x!, y!] as const })));
    return { name, look: lookNumbers(look, 270, seen), state: step(numbers, histogram(patches, numbers)), pixels };
  });
}

export const nightOver = (ground: number) => present(worldCases(1, ground).find(({ name }) => name === 'night') ?? null);

// source: cone shares of stones of sRGB (204, 119, 34) and (235, 225, 200) under the white of the scene, by the inverse of its look matrix
export const STONES = { white: [1, 1, 1], ochre: [.3212, .2439, .0481], cream: [.7723, .7525, .6033] } as const;
export const stonesIn = (white: readonly number[]): Pixel[] => Object.values(STONES).map(row => ({ light: white.map((v, c) => v * row[c]!), at: [240, 135] }));
