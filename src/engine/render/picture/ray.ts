import { add, dot, len, scale, sub, unit, type Vector3 } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { exp, expm1 } from '../../../core/math/det';
import { phaseCs } from '../../../core/physics/light/phase.twin';
import { broken } from '../../../core/result';
import type { LampGiver } from './contract';

interface Source {
  readonly address: string;
  readonly emitterId?: number;
  readonly motionPx?: readonly [number, number];
}

export type Contribution = Source & (
  | {
      kind: 'volume';
      fromM: number;
      toM: number;
      emissionWm3Sr: Vec3;
      extinctionPerM: Vec3;
      scatteringWm3Sr?: Vec3;
      scatteringPerM?: Vec3;
      asymmetryG?: number;
    }
  | { kind: 'point'; distanceM: number; irradianceWm2: Vec3; coverage: number; lampOnly?: boolean }
  | { kind: 'surface'; distanceM: number; emittedWm2Sr?: Vec3; reflectedWm2Sr?: Vec3; radianceWm2Sr?: Vec3; transmission: Vec3 }
  | { kind: 'far'; radianceWm2Sr: Vec3 }
);

interface Edge {
  distanceM: number;
  order: number;
  source: Contribution;
}

const isGlowing = (v?: Vec3) => !!v && (v[0]! > 0 || v[1]! > 0 || v[2]! > 0);
const emitterTag = (source: Source): string | number | undefined =>
  source.emitterId !== undefined && source.emitterId !== 0 ? source.emitterId : undefined;

function scatterFromLamps(
  medium: Extract<Contribution, { kind: 'volume' }>,
  lamps: readonly LampGiver[],
  rayDir: Vector3,
  midM: number,
  out: Vec3,
): void {
  const sigma = medium.scatteringPerM;
  if (!sigma || !(sigma[0]! > 0 || sigma[1]! > 0 || sigma[2]! > 0) || !lamps.length) return;
  const g = medium.asymmetryG ?? 0;
  const atM = scale(rayDir, midM);
  const selfId = emitterTag(medium);
  for (const lamp of lamps) {
    if (selfId !== undefined && lamp.emitterId === selfId) continue;
    if (lamp.emitterId === undefined && lamp.address === medium.address) continue;
    let toLamp: Vector3;
    let flux: Vec3;
    if (lamp.positionM && lamp.powerW) {
      const delta = sub(lamp.positionM, atM);
      const dist2 = dot(delta, delta);
      if (!(dist2 > 0)) continue;
      toLamp = unit(delta);
      const inv = 1 / (4 * Math.PI * dist2);
      flux = [lamp.powerW[0]! * inv, lamp.powerW[1]! * inv, lamp.powerW[2]! * inv];
    } else if (lamp.direction && lamp.irradianceWm2) {
      toLamp = unit(lamp.direction);
      flux = lamp.irradianceWm2;
    } else continue;
    const phase = phaseCs(Math.max(-1, Math.min(1, dot(rayDir, toLamp))), g);
    for (let c = 0; c < 3; c++) out[c]! += sigma[c]! * flux[c]! * phase;
  }
}

export class LightRay {
  private readonly edges: Edge[] = [];
  private readonly lamps: LampGiver[] = [];
  readonly radianceWm2Sr: Vec3 = [0, 0, 0];
  readonly transmission: Vec3 = [1, 1, 1];
  depthM = Infinity;
  motionPx?: readonly [number, number];
  samples = 0;
  constructor(readonly solidAngleSr: number, readonly direction: Vector3 = [0, 0, 1]) {}

  addLamp(lamp: LampGiver): void {
    this.lamps.push(lamp);
  }

  add(source: Contribution): void {
    if (source.kind === 'volume') {
      if (!(source.fromM >= 0 && source.toM > source.fromM && Number.isFinite(source.toM)))
        broken('Clip each emitting volume to a positive length in front of the eye');
      this.edges.push({ distanceM: source.fromM, order: 3, source }, { distanceM: source.toM, order: 0, source });
    } else {
      const distanceM = source.kind === 'far' ? Infinity : source.distanceM;
      if (!(distanceM >= 0)) broken('Put each emitter in front of the eye');
      this.edges.push({ distanceM, order: source.kind === 'surface' ? 1 : 2, source });
    }
  }

  resolve(): this {
    this.edges.sort((a, b) => a.distanceM - b.distanceM || a.order - b.order ||
      (a.source.address < b.source.address ? -1 : a.source.address > b.source.address ? 1 : 0));
    let opaqueM = Infinity;
    for (const { distanceM, order, source } of this.edges) {
      if (!order) continue;
      if (source.kind === 'surface' && !source.transmission.some(t => t > 0)) {
        opaqueM = Math.min(opaqueM, distanceM);
      } else if (source.kind === 'point' && !source.lampOnly && source.coverage >= 1) {
        opaqueM = Math.min(opaqueM, distanceM);
      }
    }
    const seenIds = new Set<number>();
    const seenGlowingAddresses = new Set<string>();
    for (const { distanceM, order, source } of this.edges) {
      if (!order || distanceM > opaqueM) continue;
      if (source.kind === 'surface') {
        if (source.emitterId) seenIds.add(source.emitterId);
        if (isGlowing(source.emittedWm2Sr)) seenGlowingAddresses.add(source.address);
      } else if (source.kind === 'volume' && distanceM < opaqueM) {
        if (source.emitterId) seenIds.add(source.emitterId);
        if (isGlowing(source.emissionWm3Sr)) seenGlowingAddresses.add(source.address);
      }
    }
    const active = new Set<Extract<Contribution, { kind: 'volume' }>>();
    const { radianceWm2Sr, transmission } = this;
    let lastM = 0;
    const totalEmission: Vec3 = [0, 0, 0];
    const totalExtinction: Vec3 = [0, 0, 0];
    for (const { distanceM, order, source } of this.edges) {
      if (!transmission.some(t => t > 0)) break;
      if (order && source.kind === 'point' && (source.lampOnly || (source.emitterId && seenIds.has(source.emitterId)) || seenGlowingAddresses.has(source.address))) {
        continue;
      }
      if (active.size && distanceM > lastM) {
        const lengthM = distanceM - lastM;
        const midM = 0.5 * (lastM + distanceM);
        totalEmission[0] = totalEmission[1] = totalEmission[2] = 0;
        totalExtinction[0] = totalExtinction[1] = totalExtinction[2] = 0;
        for (const medium of active) {
          for (let c = 0; c < 3; c++) {
            totalEmission[c]! += medium.emissionWm3Sr[c]! + (medium.scatteringWm3Sr?.[c] ?? 0);
            totalExtinction[c]! += medium.extinctionPerM[c]!;
          }
          if (this.lamps.length) scatterFromLamps(medium, this.lamps, this.direction, midM, totalEmission);
        }
        // source: formal solution of dI/ds = j - k I for a homogeneous interval, Rybicki & Lightman §1.4.
        for (let c = 0; c < 3; c++) {
          const extinction = totalExtinction[c]!;
          const depth = extinction * lengthM;
          const effectiveM = depth ? -expm1(-depth) / extinction : lengthM;
          radianceWm2Sr[c]! += transmission[c]! * totalEmission[c]! * effectiveM;
          transmission[c]! *= exp(-depth);
        }
        this.samples += active.size;
      }
      lastM = distanceM;
      if (!order) {
        if (source.kind === 'volume') active.delete(source);
        continue;
      }
      if (distanceM < this.depthM) {
        this.depthM = distanceM;
        this.motionPx = source.motionPx;
      }
      if (source.kind === 'volume') { active.add(source); continue; }
      this.samples++;
      for (let c = 0; c < 3; c++) {
        const light = source.kind === 'point'
          ? source.irradianceWm2[c]! / this.solidAngleSr
          : source.kind === 'surface'
            ? (source.radianceWm2Sr?.[c] ?? ((source.emittedWm2Sr?.[c] ?? 0) + (source.reflectedWm2Sr?.[c] ?? 0)))
            : source.radianceWm2Sr[c]!;
        radianceWm2Sr[c]! += transmission[c]! * light;
        if (source.kind === 'surface') transmission[c]! *= source.transmission[c]!;
        if (source.kind === 'point') transmission[c]! *= 1 - source.coverage;
      }
    }
    return this;
  }
}

export function surfaceLeaving(emittedWm2Sr: Vec3, reflectedWm2Sr: Vec3): Vec3 {
  return add(emittedWm2Sr, reflectedWm2Sr);
}
export function lampIrradianceWm2(powerW: Vec3, distanceM: number): Vec3 {
  const denom = 4 * Math.PI * distanceM * distanceM;
  return [powerW[0]! / denom, powerW[1]! / denom, powerW[2]! / denom];
}
export function rayDistanceM(from: Vector3, to: Vector3): number {
  return len(sub(to, from));
}
