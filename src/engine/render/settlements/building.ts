import type { Frame, Vec3 } from '../../../core/physics/frames/coordinates';
import { log2, two } from '../../../core/math/det';
import { pixelFootprint } from '../../../core/math/geometry/projection';
import type { TownPlot } from '../../../makers/built/settlements/town';
import type { Building } from '../../../makers/built/towns/buildings/gives';
import type { LaidScene } from '../../../makers/shared/laid/scene';
import type { Answer, Face } from '../../../universe/address/faces';
import { answerWords } from '../../simulate/settlements/face-fault';
import { addressedVisits } from './at-body';
import type { Cell, Eye, Extent, WorldLevel } from '../level/world';
import { localPointToBody3, makeBodyTangentFrame } from './draw';
import { drawLaid } from './laid';
import { distanceToPointM, eyeInBodyFrame } from './region';

export const PLOT_BUILDING = 'settlements/building-detail';
export interface PlotCell extends Cell {
  readonly plot: TownPlot;
  readonly region: { readonly centreDir: readonly [number, number, number] };
  readonly context: { readonly bodyFrame: Frame; readonly world: { readonly causes: { readonly radiusM: number } } };
}
interface BuiltCell extends PlotCell {
  building: Building;
  mesh: LaidScene;
  extent: Extent;
}

export function plotExtent({ context, region, plot }: PlotCell, eye: Eye): Extent {
  const tangent = makeBodyTangentFrame(0, region.centreDir, context.world.causes.radiusM);
  const pos = localPointToBody3(tangent, plot.centre, plot.building.baseElevationM);
  const radiusM = Math.max(...plot.building.footprint.map(([eastM, northM]) =>
    Math.hypot(eastM - plot.centre[0], northM - plot.centre[1], plot.building.heightM)));
  return { distanceM: distanceToPointM(eyeInBodyFrame(eye, context.bodyFrame), pos), radiusM, errorM: radiusM };
}

export function plottedBuildings(face: Face<Building>, wake: () => void) {
  const readings = addressedVisits<Building>({ wake }, 'buildings', (asked, watch) => { watch(face); return face.of(asked); });
  const meshes = new WeakMap<Building, Map<number, Answer<LaidScene>>>();
  const faults = new Map<string, string>();

  const level: WorldLevel<BuiltCell, PlotCell> = {
    here(plotCell, eye) {
      const { address, region } = plotCell;
      const answer = readings.at({ address, moment: eye.time });
      if (!answer?.ok) return [];
      const building = answer.value;
      const extent = plotExtent(plotCell, eye);
      const cellM = two(Math.floor(log2(pixelFootprint(extent.distanceM, eye.focalPx))));
      let made = meshes.get(building);
      if (!made) meshes.set(building, made = new Map());
      let mesh = made.get(cellM);
      if (!mesh) {
        mesh = building.at({ direction: [...region.centreDir] as Vec3, cellM });
        made.set(cellM, mesh);
      }
      if (!mesh.ok) {
        faults.set(address, answerWords(mesh.error));
        return [];
      }
      return [{ ...plotCell, passKey: address + '/' + cellM, building, mesh: mesh.value, extent: { ...extent, errorM: 0 } }];
    },
    size: built => built.extent,
    children: () => [],
    flat({ building, context, region, mesh }, _, scene) {
      const tangent = makeBodyTangentFrame(scene.space(context.bodyFrame), region.centreDir, context.world.causes.radiusM);
      drawLaid(scene, tangent, building.placement, mesh);
    },
  };

  return {
    level,
    begin() {
      readings.begin();
      faults.clear();
    },
    get late() { return readings.late; },
    get faults() { return [...readings.faults, ...[...faults].map(([address, fault]) => address + ' ' + fault)]; },
  };
}
