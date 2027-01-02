import type { Vector3 } from '../../../../core/math/vec';
import { solarLuminosityW } from '../../../../core/physics/constants';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { Lines } from '../../../../core/physics/light/emission/lines';
import { linesSeen } from '../../../../core/physics/light/emission/seen-lines';
import type { Birth } from '../../../../makers/cosmos/discs/planet-forming-disc';
import { AU } from '../../../../universe/systems/record';

// source: arXiv:2410.18033 (Pascucci et al. 2024), a hollow cone of H2 15 to 50 degrees off the axis that meets the disc 6 to 15 au out and is seen past 100 au; 32 degrees and 14 au are the numbers of the old march, 5e7786bb6 birth-disc/march.wgsl
export const HOLLOW = { foot: 22, lean: .62, wide: .13, fades: 170, ends: 1150, least: 4 } as const;
// source: arXiv:1608.06992 (Simon et al. 2016), four fifths of the slow [O I] comes from within 5 au; an exponential in space has that share there
export const NEAR_AU = 1.17;
// source: arXiv:1608.06992, [O I] 5577 to 6300 is .25; arXiv:2410.18033, H2 S(9) at 4.695 um is at most half of 2.12 um
const OXYGEN: Lines = [[.63003, .8], [.55773, .2]], HYDROGEN: Lines = [[2.12183, .67], [4.6947, .33]];

// source: OURS, past half as far again as the wind's own end a thirtieth of its light is left to a ray
export const reachAu = ({ rmax, winds }: Birth) => winds ? Math.max(rmax, 1.5 * HOLLOW.ends) : rmax;

const hollowAt = (across: number, up: number) => {
  const r = Math.hypot(across, up), off = (across / (up + HOLLOW.foot) - HOLLOW.lean) / HOLLOW.wide;
  return up < HOLLOW.least || Math.abs(off) > 3 ? 0 : Math.exp(-.5 * off * off) / (1 + (r / HOLLOW.fades) ** 2.4) * Math.exp(-((r / HOLLOW.ends) ** 3));
};
let hollowAu3: number | undefined;
function hollowVolume(): number {
  let sum = 0;
  for (let i = 0; i < 400; i++) {
    const up = HOLLOW.least * (2500 / HOLLOW.least) ** ((i + .5) / 400), step = up * Math.log(2500 / HOLLOW.least) / 400, middle = HOLLOW.lean * (up + HOLLOW.foot), wide = HOLLOW.wide * (up + HOLLOW.foot);
    for (let k = 0; k < 60; k++) { const across = middle + wide * (6 * (k + .5) / 60 - 3); if (across > 0) sum += 2 * 2 * Math.PI * across * hollowAt(across, up) * step * 6 * wide / 60; }
  }
  return sum;
}

export function windLight({ winds }: Birth, bands: Bands): { readonly oxygen: Vector3; readonly hydrogen: Vector3 } | undefined {
  if (!winds) return undefined;
  const of = (lines: Lines, suns: number, au3: number) => linesSeen(bands, lines, suns * solarLuminosityW / (4 * Math.PI * au3 * AU * AU)) as Vector3;
  return { oxygen: of(OXYGEN, winds.oxygenSuns, 8 * Math.PI * NEAR_AU ** 3), hydrogen: of(HYDROGEN, winds.hydrogenSuns, hollowAu3 ??= hollowVolume()) };
}
