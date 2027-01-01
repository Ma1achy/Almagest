import type { Vector3 } from '../../../../core/math/vec';
import { grainOptics } from '../../../../core/physics/light/dust/grain';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { HYDROGEN, OXYGEN, type Lines } from '../../../../core/physics/light/emission/lines';
import { linesSeen } from '../../../../core/physics/light/emission/seen-lines';
import { caseBPerPhoton } from '../../../../core/physics/light/gas/recombination';
import type { NamedRows } from '../../../../engine/render/picture/named-rows';
import type { Birth, BoiledFront } from '../../../../makers/cosmos/discs/planet-forming-disc';
import { AU } from '../../../../universe/systems/record';
import { waves, white } from '../bands';
import { starSpec } from '../optics';

// source: 5e7786bb6 belts/boiled.wgsl, its skin in H-alpha, the greater shell of [O III] outside it and the thin edge of [N II] inside, as shares of the light of H-alpha
const GREEN = .59, EDGE = .22;
const NITROGEN: Lines = [[.65835, 1], [.65481, .34]];
// source: 5e7786bb6 belts/boiled.ts, the depth in visible light of the dust that the gas carries off, across the front
const CARRIED = .7;

export const frontReachAu = ({ frontAu, tailAu }: BoiledFront) => 1.04 * tailAu + 1.7 * frontAu;
const scaled = (lines: Lines, share: number): Lines => lines.map(([um, k]) => [um, k * share]);

/** The front at which the light of a hot star strips a disc: `axes` are those of the disc, by which `toHotStar` is told. */
export function frontRows(birth: Birth, front: BoiledFront, axes: readonly number[], centre: Vector3, bands: Bands): Pick<NamedRows, 'data' | 'points' | 'light'> {
  const out = new Float32Array(4 * 7), row = (at: number, ...values: readonly number[]) => out.set(values, 4 * at), um = waves(bands);
  const sun = [0, 1, 2].map(i => front.toHotStar.reduce((sum, x, k) => sum + x * axes[3 * k + i]!, 0));
  // source: Osterbrock & Ferland, case B: every photon that can ionise and is spent at the front gives its share of H-alpha, to all sides alike
  const wattsPerM2Sr = front.photonsM2S * caseBPerPhoton('Ha') * 1e-7 / (4 * Math.PI), light = white(bands), star = starSpec(birth, um);
  row(0, ...sun, front.frontAu);
  row(1, ...centre, front.tailAu);
  row(2, ...linesSeen(bands, HYDROGEN, wattsPerM2Sr), front.seed);
  row(3, ...linesSeen(bands, scaled(OXYGEN, GREEN / 1.335), wattsPerM2Sr), front.discAu);
  row(4, ...linesSeen(bands, scaled(NITROGEN, EDGE / 1.34), wattsPerM2Sr));
  row(5, ...star.map((x, c) => x * light[c]!));
  row(6, ...um.map(x => CARRIED * grainOptics(x, 5.5).k), AU);
  return { data: out, points: [], light: [2, 3, 4, 5] };
}
