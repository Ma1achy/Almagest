import { heard } from '../../../core/workers/spawn';
import { answerWords } from '../../../engine/simulate/settlements/face-fault';
import type { OpenWorld, WorldHost } from '../../../engine/render/level/open-world';
import type { WorldLevel } from '../../../engine/render/level/world';
import { drawPolyline3, localPointToBody3, makeBodyTangentFrame, SETTLEMENT_COLOURS } from '../../../engine/render/settlements/draw';
import type { PeopleBuildingCell } from '../../../engine/render/settlements/levels';
import { distanceToPointM, eyeInBodyFrame } from '../../../engine/render/settlements/region';
import { bodyFaceFault } from '../../../engine/render/settlements/at-body';
import type { Building } from '../../../makers/built/towns/buildings/gives';
import { passagesOf } from '../../../makers/built/towns/buildings/passages';
import type { Answer, PlaceAsked } from '../../../universe/address/faces';
import { touches } from '../../../universe/address/place-key';

interface Reading { readonly asked: PlaceAsked; answer?: Answer<Building> }
type PassageCell = PeopleBuildingCell & { readonly building: Building };

export async function openPassages(host: WorldHost): Promise<OpenWorld> {
  const found = await host.take('buildings');
  if (!found.ok) return bodyFaceFault(found.error);
  const face = found.value;
  const readings = new Map<string, Reading>();
  let shown = false, seen = new Set<string>();

  face.moved?.(addresses => {
    for (const address of readings.keys()) if (touches(addresses, address)) readings.delete(address);
    if (shown) host.wake();
  });

  async function read(reading: Reading) {
    const answer = await face.of(reading.asked);
    if (readings.get(reading.asked.address) === reading) {
      reading.answer = answer;
      host.wake();
    }
  }

  const overlay: WorldLevel<PassageCell, PeopleBuildingCell> = {
    here(parent, eye) {
      if (!shown) return [];
      const address = parent.address;
      seen.add(address);
      let reading = readings.get(address);
      if (!reading || reading.asked.moment !== eye.time) {
        reading = { asked: { address, moment: eye.time } };
        readings.set(address, reading);
        heard(read(reading), 'Reading passages at ' + address);
      }
      return reading.answer?.ok ? [{ ...parent, building: reading.answer.value }] : [];
    },
    size({ context, region, plot }, eye) {
      const tangent = makeBodyTangentFrame(0, region.centreDir, context.world.causes.radiusM);
      const point = localPointToBody3(tangent, plot.centre, plot.elevationM);
      return { distanceM: distanceToPointM(eyeInBodyFrame(eye, context.bodyFrame), point),
        radiusM: Math.sqrt(plot.areaM2), errorM: 0 };
    },
    children: () => [],
    flat({ context, region, building }, _, scene) {
      const { originM: [frontEastM, frontNorthM, baseM], along: [east, north] } = building.placement;
      const tangent = makeBodyTangentFrame(scene.space(context.bodyFrame), region.centreDir, context.world.causes.radiusM);
      for (const passage of passagesOf(building)) {
        const plan = passage.map(([x, y]) => [frontEastM + east * x - north * y, frontNorthM + north * x + east * y] as const);
        const heightsM = passage.map(point => point[2] + baseM);
        drawPolyline3(scene, tangent, plan, heightsM, SETTLEMENT_COLOURS.laneLine, 0);
      }
    },
  };

  return {
    roots: ['buildings/passages'],
    levels: () => ({ 'buildings/passages': overlay }),
    begin(request) {
      shown = request.debug.system === 'buildings/passages';
      for (const address of readings.keys()) if (!shown || !seen.has(address)) readings.delete(address);
      seen = new Set();
    },
    get late() { return [...seen].filter(address => !readings.get(address)?.answer); },
    get faults() { return [...seen].flatMap(address => {
      const answer = readings.get(address)?.answer;
      return answer && !answer.ok ? [address + ' ' + answerWords(answer.error)] : [];
    }); },
  };
}
