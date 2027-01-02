import { observer, xyzToRgb } from '../../../../../core/physics/light/cie';
import { planckUm } from '../../../../../core/physics/light/planck';
import { escaped } from '../../../../../core/physics/light/within/walk';
import { throughSkin, type LivingSkin } from '../../../../../core/physics/matter/substances/living';
import { broken } from '../../../../../core/result';
import type { Millimetres } from '../../../../../core/units';
import type { Rgb } from './record';

const COLOURS_UM = [0.45, 0.48, 0.51, 0.54, 0.57, 0.59, 0.61, 0.64, 0.68] as const;
const PACKETS = 3000;

export interface LidLight {
  readonly through: Rgb;
  readonly lossPerMm: Rgb;
  readonly sentBack: Rgb;
}

const kept = new Map<string, LidLight>();

function seenAs(shares: readonly number[]): Rgb {
  const sum = (of: (i: number) => number) => {
    const xyz = [0, 0, 0];
    COLOURS_UM.forEach((um, i) => observer(um * 1000).forEach((x, axis) => { xyz[axis]! += x * planckUm(um, 5600) * of(i); }));
    return xyz;
  };
  const white = sum(() => 1), seen = sum(i => shares[i]!), whiteRgb = xyzToRgb(white), rgb = xyzToRgb(seen).map((x, c) => x / whiteRgb[c]!);
  const grey = seen[1]! / white[1]!, low = Math.min(...rgb), least = 0.02 * grey, share = low < least ? (grey - least) / (grey - low) : 1;
  return [grey + (rgb[0]! - grey) * share, grey + (rgb[1]! - grey) * share, grey + (rgb[2]! - grey) * share];
}

export function lidLight(skin: LivingSkin, thicknessMm: Millimetres): LidLight {
  const key = JSON.stringify([skin, thicknessMm]), found = kept.get(key);
  if (found) return found;
  const walked = (mm: Millimetres) => COLOURS_UM.map(um => {
    const answer = throughSkin(skin, um, mm, PACKETS);
    if (answer.ok) return answer.value;
    return broken(answer.error.kind === 'invalid-walk' ? answer.error.says : 'Give the walk through a lid more events');
  });
  const whole = walked(thicknessMm), thin = walked(thicknessMm * 0.6);
  const through = seenAs(whole.map(one => escaped(one.rear))), thinner = seenAs(thin.map(one => escaped(one.rear)));
  const loss = (c: 0 | 1 | 2) => Math.log(thinner[c] / through[c]) / (0.4 * thicknessMm);
  const made: LidLight = { through, lossPerMm: [loss(0), loss(1), loss(2)], sentBack: seenAs(whole.map(one => escaped(one.front))) };
  if (kept.size > 32) kept.clear();
  kept.set(key, made);
  return made;
}
