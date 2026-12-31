import type { OpenWorld, WorldHost } from '../../../engine/render/level/open-world';
import type { WorldLevel } from '../../../engine/render/level/world';
import { drawPolyline3, localPointToBody3, makeBodyTangentFrame, SETTLEMENT_COLOURS } from '../../../engine/render/settlements/draw';
import type { PeopleBuildingCell } from '../../../engine/render/settlements/levels';
import { distanceToPointM, eyeInBodyFrame } from '../../../engine/render/settlements/region';
import { addressedVisits, bodyFaceFault } from '../../../engine/render/settlements/at-body';
import type { Building } from '../../../makers/built/towns/buildings/gives';
import { passagesOf } from '../../../makers/built/towns/buildings/passages';

type PassageCell = PeopleBuildingCell & { readonly building: Building };

export async function openPassages(host: WorldHost): Promise<OpenWorld> {
  const found = await host.take('buildings');
  if (!found.ok) return bodyFaceFault(found.error);
  const face = found.value;
  const readings = addressedVisits<Building>(host, 'buildings', (asked, watch) => { watch(face); return face.of(asked); });
  let shown = false;

  const overlay: WorldLevel<PassageCell, PeopleBuildingCell> = {
    here(parent, eye) {
      if (!shown) return [];
      const answer = readings.at({ address: parent.address, moment: eye.time });
      return answer?.ok ? [{ ...parent, building: answer.value }] : [];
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
      readings.begin(shown);
    },
    get late() { return readings.late; },
    get faults() { return readings.faults; },
  };
}
