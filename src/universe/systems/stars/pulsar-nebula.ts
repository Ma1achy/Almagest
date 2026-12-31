import { unit, type Vector3 } from '../../../core/math/vec';
import { draw } from '../../../core/random/chain';
import { seconds, type Moment } from '../../time/clock';
import { spinPower, type CompactLook } from './compact';

export interface PulsarWebTrait {
  readonly seed: number;
  readonly ageKy: number;
  readonly spinPowerW: number;
  readonly radiusPc: number;
  readonly axis: Vector3;
  readonly stretch: number;
  readonly count: number;
  readonly split: number;
  readonly shockFrac: number;
}

// source: cloud/compact-look-4 wind.py + Crab/Vela PWN scaling (young spin-down pulsars < 50 kyr)
const PWN_FIELD_OVER_DAY2_MIN = 1.7e11;
const PWN_SPIN_POWER_MIN_W = 1e29;
const PWN_MAX_AGE_KY = 50;

// source: cloud/compact-look-4 compact-look/nebula.py L_NEB, the Crab's visible light, and its spin power
const CRAB_VISIBLE_W = 1.3e29, CRAB_SPIN_POWER_W = 4.5e31;
export const windScale = ({ spinPowerW }: PulsarWebTrait): number => Math.min(20, Math.max(0.05, spinPowerW / CRAB_SPIN_POWER_W));
export const nebulaVisibleW = (trait: PulsarWebTrait): number => CRAB_VISIBLE_W * windScale(trait);

export function pulsarWebFromCompact(compact: CompactLook, ageGyr: number | undefined, moment: Moment): PulsarWebTrait | undefined {
  const star = compact.star;
  if (star.kind !== 'neutron star') return undefined;
  if (star.field / (compact.day * compact.day) <= PWN_FIELD_OVER_DAY2_MIN) return undefined;
  const powerW = spinPower(compact.day, star.field);
  if (powerW < PWN_SPIN_POWER_MIN_W) return undefined;
  const baseAgeKy = ageGyr !== undefined ? Math.max(0.15, ageGyr * 1e6) : 1.0 + Math.max(0, seconds(moment - compact.since) / (3.15576e10));
  if (baseAgeKy > PWN_MAX_AGE_KY) return undefined;
  // source: Chevalier (2005) PWN expansion scaling R ~ (E_dot t / rho)^(1/5), anchored to Crab 1.7 pc at 1 kyr
  const radiusPc = Math.min(4.5, Math.max(0.35, 1.7 * ((powerW / 4.5e31) ** 0.2) * ((baseAgeKy / 1.0) ** 0.6)));
  const s = compact.seed;
  const stretch = 1.15 + 0.35 * draw(s, 'pwn.stretch', 0);
  // source: tools/studies/nebula-lab/net.py Crab PWN uses count=130, split=4
  const count = Math.round(105 + 45 * draw(s, 'pwn.count', 0));
  const split = Math.round(3 + 2 * draw(s, 'pwn.split', 0));
  const axis = unit([
    Math.sin(star.lean) * Math.cos(star.leanAt),
    Math.sin(star.lean) * Math.sin(star.leanAt),
    Math.cos(star.lean),
  ]);
  return {
    seed: s,
    ageKy: baseAgeKy,
    spinPowerW: powerW,
    radiusPc,
    axis,
    stretch,
    count,
    split,
    shockFrac: 0.082,
  };
}
