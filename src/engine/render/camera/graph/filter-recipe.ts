import type { Vector3 } from '../../../../core/math/vec';
import { planckJs } from '../../../../core/physics/constants';
import { W_M2_HZ_PER_NMGY } from '../../../../core/physics/light/planck';
import type { BandColour } from '../../../../makers/cosmos/galaxy/spectrum/band-colours';

interface Exposure { readonly electronsPerNmgy: Vector3; readonly skyNmgyArcsec2: Vector3; readonly readElectrons2: number }

export interface FilterRecipe {
  readonly bands: readonly BandColour[];
  readonly white: Vector3;
  readonly softness: number;
  readonly hueGain: number;
  readonly blackShare: number;
  readonly brightestShare: number;
  readonly exposure: Exposure;
}

interface Observing { readonly areaM2: number; readonly throughput: number; readonly seconds: number; readonly bandShares: Vector3; readonly skyMagArcsec2: Vector3; readonly readElectrons: number; readonly reads: number }

const three = (value: (channel: 0 | 1 | 2) => number): Vector3 => [value(0), value(1), value(2)];

function exposed({ areaM2, throughput, seconds, bandShares, skyMagArcsec2, readElectrons, reads }: Observing): Exposure {
  return {
    electronsPerNmgy: three(c => W_M2_HZ_PER_NMGY * bandShares[c] / planckJs * areaM2 * throughput * seconds),
    skyNmgyArcsec2: three(c => 10 ** (.4 * (22.5 - skyMagArcsec2[c]))),
    readElectrons2: readElectrons ** 2 * reads,
  };
}

// source: branch cloud/galaxy-real, tools/galaxy-real/develop.py: Hubble with F814W, F555W and F435W for red, green and blue, F658N into red and a little into blue, forty minutes each
export const HUBBLE_PORTRAIT: FilterRecipe = {
  bands: [
    { band: 'hst.acs.f814w', colour: [1, 0, 0] }, { band: 'hst.acs.f555w', colour: [0, 1, 0] }, { band: 'hst.acs.f435w', colour: [0, 0, 1] },
    { band: 'hst.acs.f658n', colour: [1, 0, .381], weight: .3, linesOnly: true },
  ],
  white: [.52, .9, 1.58],
  softness: 250,
  hueGain: 2.2,
  blackShare: .001,
  brightestShare: .999,
  exposure: exposed({ areaM2: 4, throughput: .32, seconds: 2400, bandShares: [.25 / .806, .12 / .536, .08 / .433], skyMagArcsec2: [22.1, 22.5, 23.1], readElectrons: 5, reads: 4 }),
};
