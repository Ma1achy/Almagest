import { len, scale, sub, unit, type Vector3 } from '../../../core/math/vec';
import { direction as cubeDirection } from '../../../core/math/geometry/cube';
import { failed, succeeded } from '../../../core/result';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { childFrame, convert } from '../../../core/physics/frames/coordinates';
import { particleAxes } from '../../../makers/shared/particles/birth';
import { PARTICLE_DESIGNS } from '../../../makers/shared/particles/designs';
import { describeParticleFault } from '../../../makers/shared/particles/faults';
import { toBall } from '../../../makers/cosmos/strange/radius';
import { altitudeOver, radialM } from '../../../makers/land/planet-sites/land/ground/datum-radius';
import type { ParticleReading, Particles, ParticleSpot } from '../../../makers/shared/particles/gives';
import type { ParticleSourceRecord } from '../../../makers/shared/particles/types';
import type { ParticleAsk } from '../../simulate/particles/work';
import type { Answer } from '../../../universe/address/faces';
import { tileForDirection } from '../../../universe/address/tile-spot';
import type { FlatScene } from '../debug-picture/scene';
import type { GroundBody } from '../level/system';
import type { Eye } from '../level/world';
import type { Clouds } from '../volume/clouds/gives';
import { ParticleFrameWriter } from './frame';
import { glintOf, type Glint } from './glint';

const cellM = Math.max(...Object.values(PARTICLE_DESIGNS)
  .filter(design => design.causes.birth === 'drops' || design.causes.birth === 'flakes')
  .map(design => 2 * design.parts.emission.halfExtentM[0]));

export const fallSeen = (body: GroundBody, eye: Eye) => !!fallPlace(body, eye);

export interface FallPlace { readonly direction: Vector3; readonly heightM: number; readonly radiusM: number; readonly toBall?: Vector3; readonly gravityMS2?: number; readonly molarKgMol?: number }
export interface Falls extends Omit<ParticleReading, 'settled'> { readonly glints?: readonly (Glint | undefined)[] }

export function fallPlace({ own, sphere }: GroundBody, eye: Eye): FallPlace | undefined {
  if (!own) return;
  const eyeM = convert(eye.at, own).offset, awayM = len(eyeM);
  if (!awayM) return;
  const heightM = altitudeOver(sphere, eyeM);
  if (Math.abs(heightM) > cellM * eye.focalPx) return;
  return { direction: unit(eyeM, awayM), heightM, radiusM: sphere.radiusM, toBall: toBall(sphere),
    gravityMS2: sphere.gravity ?? sphere.planet?.gravity ?? sphere.land?.gravity, molarKgMol: sphere.air?.molarKg };
}

// source: OURS, drops are born cell by cell, so what falls round an eye is that of the middle of its cell
export function fallCell(place: FallPlace): FallPlace {
  const { mid } = tileMiddle(place.direction, place.radiusM);
  return { ...place, direction: mid, heightM: (Math.floor(place.heightM / cellM) + .5) * cellM };
}
function tileMiddle(direction: Vector3, radiusM: number) {
  const { face, level, i, j } = tileForDirection(direction, radiusM, cellM), wide = 2 ** level;
  return { mid: [...cubeDirection(face, 2 * (i + .5) / wide - 1, 2 * (j + .5) / wide - 1)] as Vector3 };
}

export function fallsRound(particles: Particles, place: FallPlace, contact?: ParticleSpot['contact'], lit?: { readonly clouds: Pick<Clouds, 'column'>; readonly bands: Bands }): Answer<Falls> {
  if (!particles.at) return failed({ kind: 'part-not-in-yet', what: 'local particle readings' });
  const sample = particles.at({ ...place, contact, cellM }, cellM);
  if (!sample.ok) return sample;
  const { settled: _, ...reading } = sample.value;
  if (!lit) return succeeded(reading);
  const { direction, heightM } = place, radiusM = radialM(place.radiusM, place.toBall, direction), column = lit.clouds.column({ direction, heightM, cellM });
  if (!column.ok) return column;
  const eyeM = scale(direction, radiusM + heightM), glints: (Glint | undefined)[] = [];
  for (const { anchor, originM, parts } of reading.sources) {
    const [least, most] = parts.body.diameterRangeM, middleM = anchor ? scale(anchor.direction, anchor.radiusM + originM[2]) : eyeM, way = sub(middleM, eyeM);
    const made = glintOf(column.value, Math.max(0, heightM), len(way) ? unit(way) : unit(eyeM), (least + most) / 4, lit.bands);
    if (!made.ok) return made;
    glints.push(made.value);
  }
  return succeeded({ ...reading, glints });
}

export function showFalls({ own }: GroundBody, falls: Falls, eye: Eye, out: FlatScene, writer: ParticleFrameWriter, tell: (message: string) => void) {
  if (!own) return;
  const { sources, gaps, glints, ...conditions } = falls;
  const asks: ParticleAsk[] = [], light = new Map<ParticleSourceRecord, Glint | undefined>();
  for (const [n, source] of sources.entries()) {
    if (!source.anchor) {
      tell('Supply a body anchor for ' + source.address);
      continue;
    }
    const { direction, radiusM } = source.anchor;
    const frame = childFrame(own, { id: source.address, kind: 'body', unitPc: own.unitPc,
      offset: scale(direction, radiusM), rotation: particleAxes([...direction]).flat() });
    const placed = { ...source, frameIndex: out.space(frame) };
    light.set(placed, glints?.[n]);
    asks.push({ source: placed, distanceToCameraM: len(sub(convert(eye.at, frame).offset, source.originM)) });
  }
  if (glints) {
    const lit = writer.lightIntoScene(out, out.space(own), asks, eye.time, eye.focalPx, source => light.get(source));
    if (!lit.ok) return tell(describeParticleFault(lit.error));
    return { ...conditions, gaps, sources: sources.length, lit: lit.value.lit, points: lit.value.points };
  }
  const drawn = writer.drawIntoScene(out, out.space(own), asks, eye.time, eye.focalPx);
  if (!drawn.ok) return tell(describeParticleFault(drawn.error));
  return { ...conditions, gaps, sources: sources.length, marks: drawn.value.marksDrawn, lines: drawn.value.wayLinesDrawn };
}
