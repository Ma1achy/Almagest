import { BoundedMap } from '../../../../core/memory/cache';
import { convert, type Vec3 } from '../../../../core/physics/frames/coordinates';
import { parsecM } from '../../../../core/physics/constants';
import { add, cross, len, scale, sub } from '../../../../core/math/vec';
import { attemptAsync, type Result } from '../../../../core/result';
import { heard } from '../../../../core/workers/spawn';
import type { Answer, AnswerFault, FaceName, Faces, PlaceAsked } from '../../../../universe/address/faces';
import { touches } from '../../../../universe/address/place-key';
import type { OpenWorld, WorldHost } from '../../level/open-world';
import type { FrameReading } from '../../level/world';
import { vertexAt } from '../../matter/surface/vertex';
import type { FlatScene } from '../scene';

interface GroundMark {
  address: string;
  frame: number;
  eyeM: Vec3;
  centreM: Vec3;
  radiusM: number;
  reachM: number;
  areaM2: number;
  metresPerUnit: number;
}

function nearestGround(scene: FlatScene, { eye, made, choices }: FrameReading): GroundMark | undefined {
  let nearest: { first: number; end: number; radiusM: number; address: string; distanceM: number } | undefined;
  for (let index = 0, first = 0; index < (made?.length ?? 0); index++) {
    const { address, page, level, ends } = made![index]!, end = ends[0]!, distanceM = choices[index]!.distanceM;
    if (level === 'ground' && page && end > first && (!nearest || distanceM < nearest.distanceM)) {
      nearest = { first, end, radiusM: page.radiusM, address, distanceM };
    }
    first = end;
  }
  if (!nearest) return;
  const { first, end, address, radiusM } = nearest, { words, floats, stride } = scene.patches;
  const frame = words[first * stride + 7]!, { frame: place } = scene.spaces[frame]!, metresPerUnit = place.unitPc * parsecM;
  const pointM = (row: number) => scale(vertexAt(floats, row * stride), metresPerUnit);
  let areaM2 = 0, centreM: Vec3 = [0, 0, 0];
  for (let row = first; row < end; row += 3) {
    const a = pointM(row), b = pointM(row + 1), c = pointM(row + 2);
    const area = len(cross(sub(b, a), sub(c, a))) / 2;
    areaM2 += area;
    centreM = add(centreM, add(add(a, b), c), area / 3);
  }
  if (!(areaM2 > 0)) return;
  centreM = scale(centreM, 1 / areaM2);
  let reachM = 0;
  for (let row = first; row < end; row++) reachM = Math.max(reachM, len(sub(pointM(row), centreM)));
  return { address, frame, eyeM: scale(convert(eye.at, place).offset, metresPerUnit), centreM, radiusM, reachM, areaM2, metresPerUnit };
}

export function groundMarks<F extends FaceName>(host: WorldHost, face: F,
  draw: (value: Extract<Awaited<ReturnType<Faces[F]['of']>>, { ok: true }>['value'], ground: GroundMark, out: FlatScene) => Result<void, AnswerFault>): OpenWorld {
  type Reply = Awaited<ReturnType<Faces[F]['of']>>;
  const visits = new BoundedMap<string, { asked: PlaceAsked; answer?: Reply }>(4);
  let unwatch: (() => void) | undefined;
  async function load(entry: { asked: PlaceAsked; answer?: Reply }) {
    const result = await attemptAsync(async () => {
      const source = await host.take(face);
      if (!source.ok) return source;
      unwatch ??= source.value.moved?.(addresses => {
        for (const [key, visit] of visits) if (touches(addresses, visit.asked.address)) visits.delete(key);
        host.wake();
      });
      return source.value.of(entry.asked);
    }, (cause): AnswerFault => ({ kind: 'not-loaded', face, why: String(cause) }));
    entry.answer = (result.ok ? result.value : result) as Reply;
    host.wake();
  }
  return {
    roots: [],
    levels: () => ({}),
    drawView(out, _view, _request, reading) {
      if (!reading) return;
      const ground = nearestGround(out, reading);
      if (!ground) return;
      const { address } = ground, moment = reading.eye.time, key = address + '/' + moment;
      let entry = visits.get(key);
      if (!entry) {
        entry = { asked: { address, moment } };
        visits.set(key, entry);
        heard(load(entry), 'Markers from ' + face);
      }
      if (!entry.answer) { reading.late.push(face + ' ' + address); return; }
      const result: Answer<void> = entry.answer.ok ? draw(entry.answer.value as Parameters<typeof draw>[0], ground, out) : entry.answer;
      if (!result.ok) reading.faults.push(face + ' at ' + address + ' ' + JSON.stringify(result.error));
    },
  };
}
