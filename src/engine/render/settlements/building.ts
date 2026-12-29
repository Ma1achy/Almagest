import { heard } from '../../../core/workers/spawn';
import type { Frame, Vec3 } from '../../../core/physics/frames/coordinates';
import { log2, two } from '../../../core/math/det';
import { pixelFootprint } from '../../../core/math/geometry/projection';
import type { TownPlot } from '../../../makers/built/settlements/town';
import type { Building } from '../../../makers/built/towns/buildings/gives';
import type { LaidScene } from '../../../makers/shared/laid/scene';
import type { Answer, Face, PlaceAsked } from '../../../universe/address/faces';
import { touches } from '../../../universe/address/place-key';
import { answerWords } from '../../simulate/settlements/face-fault';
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
interface Reading {
  readonly asked: PlaceAsked;
  answer?: Answer<Building>;
  meshes: Map<number, Answer<LaidScene>>;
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
  const readings = new Map<string, Reading>();
  let seen = new Set<string>();
  const faults = new Map<string, string>();
  face.moved?.(addresses => {
    for (const address of readings.keys()) if (touches(addresses, address)) readings.delete(address);
    wake();
  });

  async function read(reading: Reading) {
    const answer = await face.of(reading.asked);
    if (readings.get(reading.asked.address) !== reading) return;
    reading.answer = answer;
    wake();
  }

  const level: WorldLevel<BuiltCell, PlotCell> = {
    here(plotCell, eye) {
      const { address, region } = plotCell;
      seen.add(address);
      let reading = readings.get(address);
      if (!reading || reading.asked.moment !== eye.time) {
        reading = { asked: { address, moment: eye.time }, meshes: new Map() };
        readings.set(address, reading);
        heard(read(reading), 'Reading building at ' + address);
      }
      const answer = reading.answer;
      if (!answer) return [];
      if (!answer.ok) {
        if (answer.error.kind !== 'nothing-there') faults.set(address, answerWords(answer.error));
        return [];
      }
      const building = answer.value;
      const extent = plotExtent(plotCell, eye);
      const cellM = two(Math.floor(log2(pixelFootprint(extent.distanceM, eye.focalPx))));
      let mesh = reading.meshes.get(cellM);
      if (!mesh) {
        mesh = building.at({ direction: [...region.centreDir] as Vec3, cellM });
        reading.meshes.set(cellM, mesh);
      }
      if (!mesh.ok) {
        faults.set(address, answerWords(mesh.error));
        return [];
      }
      return [{ ...plotCell, building, mesh: mesh.value, extent: { ...extent, errorM: 0 } }];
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
      for (const address of readings.keys()) if (!seen.has(address)) readings.delete(address);
      seen = new Set();
      faults.clear();
    },
    get late() { return [...seen].filter(address => !readings.get(address)?.answer); },
    get faults() { return [...faults].map(([address, fault]) => address + ' ' + fault); },
  };
}
