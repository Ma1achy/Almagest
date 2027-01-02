import { scale, type Vector3 } from '../../../core/math/vec';
import { solarLuminosityW } from '../../../core/physics/constants';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { linesSeen } from '../../../core/physics/light/emission/seen-lines';
import { radiationUmK } from '../../../core/physics/light/planck';
import type { NamedRows } from '../../../engine/render/picture/named-rows';
import type { VolumeBlock } from '../../../engine/render/picture/volume-store';
import { CARBON_MONOXIDE_ION, OUT_MS, RADICALS, WATER_ION } from './ion-lines';
import { bandRadiance } from '../../../engine/render/light/planck-table';
import { SOLAR_WIND_MS } from '../../../makers/cosmos/small-bodies/comet';
import { SENDS_BACK, type DustTail } from '../../../makers/cosmos/small-bodies/tails/dust';
import type { IonTail } from '../../../makers/cosmos/small-bodies/tails/ions';
import { opensBy, raysAt, RAYS } from '../../../makers/cosmos/small-bodies/tails/rays';
import { AU } from '../../../universe/systems/record';
import type { Moment } from '../../../universe/time/clock';

// source: arXiv:1404.2562 after Reach 1988, dust is 278 K warm at 1 au of the Sun
const WARM_K = 278, WARM_FROM_UM = 2.5;
// source: Jewitt & Meech 1986 as in arXiv:2409.08133, the dust of nine comets sends back 13 per cent more for each .1 um from .35 to .65; less farther on, taken as none
const REDDER_PER_UM = 1.3, REDDENS_UM = [.35, .65] as const, NEUTRAL_UM = .55;
const redness = (um: number) => 1 + REDDER_PER_UM * (Math.min(Math.max(um, REDDENS_UM[0]), REDDENS_UM[1]) - NEUTRAL_UM);
// source: an even push of 1 m/s2 gives the speeds measured in tails to within a third: 20 to 30 km/s at 3e5 km (arXiv:1403.1346; Spinrad et al. 1994), 58 at 4 to 9e5, 99 at 5e6 and some 500 at 7e7 km, this last in Hale-Bopp (Saito, Kinoshita and Brandt, all as in arXiv:1403.1346)
const FASTER_MS2 = 1;
// source: OURS, the ions that the rays bring to the axis come from the way within which water is made into them, or from the cometopause where that is wider; MEASURED in comet Lovejoy as ../../../makers/cosmos/small-bodies/tails/rays.ts
const EDGE = .5, FOLDS = .9;

export interface TailTold {
  readonly axes: readonly Readonly<Vector3>[];
  readonly centre: Vector3;
  readonly bands: Bands;
  readonly fromStarM: number;
  readonly star: { readonly kelvin: number; readonly radiusM: number; readonly watts: number };
  readonly dust: Omit<DustTail, 'cells'> & { readonly block: VolumeBlock };
  readonly ions: IonTail;
  readonly seed: number;
  readonly time: Moment;
}

export function tailRows({ axes, centre, bands, fromStarM, star, dust, ions, seed, time }: TailTold): Pick<NamedRows, 'data' | 'points' | 'light'> {
  const out = new Float32Array(4 * (15 + 2 * RAYS)), row = (at: number, ...values: readonly number[]) => out.set(values, 4 * at);
  const of = (kelvin: number) => [0, 1, 2].map(c => bandRadiance(bands, c, kelvin)) as Vector3, um = bands.channels.map(c => c.reduce((a, [at, w]) => a + at * w, 0) / c.reduce((a, [, w]) => a + w, 0) / (1 + bands.z));
  const warmK = WARM_K * (star.watts / solarLuminosityW) ** .25 * Math.sqrt(AU / fromStarM), perIon = (AU / fromStarM) ** 2 / (4 * Math.PI);
  const sent = ([[CARBON_MONOXIDE_ION, ions.carbonMonoxidePerS], [WATER_ION, ions.waterPerS]] as const).map(([lines, perS]) => { const all = lines.reduce((sum, [, watts]) => sum + watts, 0); return linesSeen(bands, lines.map(([at, watts]) => [at, watts / all] as const), perIon * perS * all); });
  for (let k = 0; k < 3; k++) row(k, ...axes[k]!, centre[k]!);
  row(3, dust.leastM, Math.log(dust.mostM / dust.leastM) / dust.radii, dust.mostM, fromStarM);
  row(4, dust.radii, dust.turns, 0);
  row(5, ...of(star.kelvin).map((light, c) => light * redness(um[c]!) * SENDS_BACK * (star.radiusM / fromStarM) ** 2), Number(Math.max(...um) > WARM_FROM_UM));
  row(6, ...um.map(at => radiationUmK / at), warmK);
  row(7, ...of(warmK));
  row(8, ...ions.axis, Math.max(EDGE * ions.pauseM, FOLDS * ions.madeWithinM));
  row(9, sent[0]![0] + sent[1]![0], sent[0]![1] + sent[1]![1], sent[0]![2] + sent[1]![2], ions.madeWithinM);
  row(10, ions.leastMs, FASTER_MS2, SOLAR_WIND_MS, Math.tan(opensBy(seed)));
  const nearer = (AU / fromStarM) ** 2;
  RADICALS.forEach(({ lines, perWater, bornM }, k) => row(11 + k, ...linesSeen(bands, lines, RADICALS[k]!.watts * nearer * perWater * ions.waterMoleculesPerS / (4 * Math.PI) ** 2 / OUT_MS), bornM / nearer));
  row(14, ...RADICALS.map(({ livesM }) => livesM / nearer));
  raysAt(seed, ions.axis, ions.leastMs, FASTER_MS2, SOLAR_WIND_MS, time).forEach(({ way, share, side, reachM, phase }, k) => { row(15 + 2 * k, ...way, share); row(16 + 2 * k, ...scale(side, reachM), phase); });
  return { data: out, points: [{ word: 4 * 4 + 3, key: dust.block.key }], light: [5, 7, 9, 11, 12, 13] };
}
