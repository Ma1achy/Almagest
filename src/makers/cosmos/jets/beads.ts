import { add, len, scale, sub, type Vector3 } from '../../../core/math/vec';
import { parsecM } from '../../../core/physics/constants';
import type { SpectralBand } from '../../../core/physics/light/spectrum/bands';
import { jetBandPower } from './march';
import type { FlowTube, JetSystemRecord } from './record';

export interface Bead { readonly atM: Vector3; readonly radiusM: number; readonly watts: Vector3 }
export interface Window { readonly band: SpectralBand; readonly weight: number; readonly channel: number }

// source: ESTIMATE, balls a tube that still show a bent tail.
export const BEADS_A_TUBE = 24;

function segments(tube: FlowTube) {
  const stride = Math.max(1, Math.ceil((tube.nodes.length - 1) / BEADS_A_TUBE));
  const out: { middle: Vector3; radius: number; volume: number }[] = [];
  for (let i = 0; i < tube.nodes.length - 1; i += stride) {
    const a = tube.nodes[i]!, b = tube.nodes[Math.min(i + stride, tube.nodes.length - 1)]!;
    const length = len(sub([...b.position], [...a.position])), radius = (a.radius + b.radius) / 2;
    out.push({ middle: scale(add([...a.position], [...b.position]), .5), radius: Math.max(radius, length / 2), volume: radius * radius * length });
  }
  return out;
}

/** A jet as glowing balls: the power of its tubes by their volumes, the dust ring and the cavity about the source. Each band's watts are kept whole. */
export function beadsOf(record: JetSystemRecord, windows: readonly Window[]): Bead[] {
  const jet: Vector3 = [0, 0, 0], ring: Vector3 = [0, 0, 0], cavity: Vector3 = [0, 0, 0];
  for (const { band, weight, channel } of windows) {
    const power = jetBandPower(record, band);
    jet[channel]! += weight * power.jetWatts;
    ring[channel]! += weight * power.dustRingWatts;
    cavity[channel]! += weight * power.cavityWatts;
  }
  const parts = record.tubes.flatMap(segments), volume = parts.reduce((sum, part) => sum + part.volume, 0), out: Bead[] = [];
  const unit = record.unitMetres;
  if (volume > 0) for (const part of parts) {
    out.push({ atM: scale(part.middle, unit), radiusM: part.radius * unit, watts: scale(jet, part.volume / volume) });
  }
  if (record.dustRing) out.push({ atM: [0, 0, 0], radiusM: record.dustRing.outerRadiusPc * parsecM, watts: ring });
  if (record.cavity && cavity.some(w => w > 0)) out.push({ atM: [0, 0, 0], radiusM: record.cavity.widthUnit * unit, watts: cavity });
  return out.filter(bead => bead.watts.some(w => w > 0));
}
