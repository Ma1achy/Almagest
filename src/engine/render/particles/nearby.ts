import { len, scale, sub, unit } from '../../../core/math/vec';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { childFrame, convert } from '../../../core/physics/frames/coordinates';
import { particleAxes } from '../../../makers/shared/particles/birth';
import { PARTICLE_DESIGNS } from '../../../makers/shared/particles/designs';
import { describeParticleFault } from '../../../makers/shared/particles/faults';
import type { Particles, ParticleSpot } from '../../../makers/shared/particles/gives';
import type { ParticleSourceRecord } from '../../../makers/shared/particles/types';
import type { ParticleAsk } from '../../simulate/particles/work';
import type { FlatScene } from '../debug-picture/scene';
import type { GroundBody } from '../level/system';
import type { Eye } from '../level/world';
import type { Clouds } from '../volume/clouds/gives';
import { ParticleFrameWriter } from './frame';
import { glintOf, type Glint } from './glint';

export interface Glints { readonly clouds: Pick<Clouds, 'column'>; readonly bands: Bands }

const cellM = Math.max(...Object.values(PARTICLE_DESIGNS)
  .filter(design => design.causes.birth === 'drops' || design.causes.birth === 'flakes')
  .map(design => 2 * design.parts.emission.halfExtentM[0]));

export const fallSeen = ({ distanceM, sphere }: Pick<GroundBody, 'distanceM' | 'sphere'>, focalPx: number) => Math.abs(distanceM - sphere.radiusM) <= cellM * focalPx;

export function nearby(body: GroundBody, particles: Particles, eye: Eye, out: FlatScene, writer: ParticleFrameWriter, tell: (message: string) => void, contact: ParticleSpot['contact'], glints?: Glints) {
  const { own, sphere } = body;
  if (!own) return;
  const eyeM = convert(eye.at, own).offset;
  const distanceM = len(eyeM), heightM = distanceM - sphere.radiusM;
  if (!distanceM || !fallSeen({ distanceM, sphere }, eye.focalPx)) return;
  if (!particles.at) return tell('Local particle readings are not in yet.');
  const sample = particles.at({ contact, direction: unit(eyeM, distanceM), heightM, cellM, radiusM: sphere.radiusM,
    gravityMS2: sphere.gravity ?? sphere.planet?.gravity ?? sphere.land?.gravity, molarKgMol: sphere.air?.molarKg }, cellM);
  if (!sample.ok) return tell(JSON.stringify(sample.error));
  const { sources, gaps, ...conditions } = sample.value;
  const asks: ParticleAsk[] = [];
  for (const source of sources) {
    if (!source.anchor) {
      tell('Supply a body anchor for ' + source.address);
      continue;
    }
    const { direction, radiusM } = source.anchor;
    const frame = childFrame(own, { id: source.address, kind: 'body', unitPc: own.unitPc,
      offset: scale(direction, radiusM), rotation: particleAxes([...direction]).flat() });
    const distanceToCameraM = len(sub(convert(eye.at, frame).offset, source.originM));
    asks.push({ source: { ...source, frameIndex: out.space(frame) }, distanceToCameraM });
  }
  if (glints) {
    const column = glints.clouds.column({ direction: unit(eyeM, distanceM), heightM, cellM });
    if (!column.ok) return tell(JSON.stringify(column.error));
    const found = new Map<ParticleSourceRecord, Glint | undefined>();
    const glint = (source: ParticleSourceRecord) => {
      if (found.has(source)) return found.get(source);
      const { anchor, originM, parts } = source, [least, most] = parts.body.diameterRangeM;
      const middleM = anchor ? scale(anchor.direction, anchor.radiusM + originM[2]) : eyeM, way = sub(middleM, eyeM);
      const made = glintOf(column.value, Math.max(0, heightM), len(way) ? unit(way) : unit(eyeM), (least + most) / 4, glints.bands);
      if (!made.ok) tell(JSON.stringify(made.error));
      const value = made.ok ? made.value : undefined;
      found.set(source, value);
      return value;
    };
    const lit = writer.lightIntoScene(out, out.space(own), asks, eye.time, eye.focalPx, glint);
    if (!lit.ok) return tell(describeParticleFault(lit.error));
    return { ...conditions, gaps, sources: sources.length, lit: lit.value.lit, points: lit.value.points };
  }
  const drawn = writer.drawIntoScene(out, out.space(own), asks, eye.time, eye.focalPx);
  if (!drawn.ok) return tell(describeParticleFault(drawn.error));
  return { ...conditions, gaps, sources: sources.length, marks: drawn.value.marksDrawn, lines: drawn.value.wayLinesDrawn };
}
