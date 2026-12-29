import { len, scale, sub, unit } from '../../../core/math/vec';
import { childFrame, convert } from '../../../core/physics/frames/coordinates';
import { particleAxes } from '../../../makers/shared/particles/birth';
import { PARTICLE_DESIGNS } from '../../../makers/shared/particles/designs';
import { describeParticleFault } from '../../../makers/shared/particles/faults';
import type { Particles, ParticleSpot } from '../../../makers/shared/particles/gives';
import type { ParticleAsk } from '../../simulate/particles/work';
import type { FlatScene } from '../debug-picture/scene';
import type { GroundBody } from '../level/system';
import type { Eye } from '../level/world';
import { ParticleFrameWriter } from './frame';

const cellM = Math.max(...Object.values(PARTICLE_DESIGNS)
  .filter(design => design.causes.birth === 'drops' || design.causes.birth === 'flakes')
  .map(design => 2 * design.parts.emission.halfExtentM[0]));

export function nearby(body: GroundBody, particles: Particles, eye: Eye, out: FlatScene, writer: ParticleFrameWriter, tell: (message: string) => void, contact: ParticleSpot['contact']) {
  const { own, sphere } = body;
  if (!own) return;
  const eyeM = convert(eye.at, own).offset;
  const distanceM = len(eyeM), heightM = distanceM - sphere.radiusM;
  if (!distanceM || Math.abs(heightM) > cellM * eye.focalPx) return;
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
  const drawn = writer.drawIntoScene(out, out.space(own), asks, eye.time, eye.focalPx);
  if (!drawn.ok) return tell(describeParticleFault(drawn.error));
  return { ...conditions, gaps, sources: sources.length, marks: drawn.value.marksDrawn, lines: drawn.value.wayLinesDrawn };
}
