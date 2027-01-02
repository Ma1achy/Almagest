import type { Frame, Vec3 } from '../../../core/physics/frames/coordinates';
import { magnitude, PI, scale, sub } from '../../../core/math/vec';
import { succeeded } from '../../../core/result';
import type { FieldBoundary } from '../../../makers/built/farmland/gives';
import type { LocalPoint2 } from '../../../makers/built/settlements/units';
import { localToSphereDir } from '../../../makers/built/settlements/world';
import type { Answer, AnswerFault, Spot } from '../../../universe/address/faces';
import { Shape, type FlatScene } from '../debug-picture/scene';
import type { Cell, Eye, Extent, WorldLevel } from '../level/world';
import { SETTLEMENT_COLOURS } from '../settlements/draw';
import { distanceToPointM, eyeInBodyFrame } from '../settlements/region';
import type { Survey } from './survey';

export interface FarmPicture {
  readonly frame: Frame;
  readonly ground: {
    readonly radiusM: number;
    at(spot: Spot): Answer<{ readonly reliefM: number; readonly figureRiseM: number }>;
  };
  readonly surveys: readonly Survey[];
  readonly abandoned: boolean;
}

interface RegionCell extends Cell { readonly picture: FarmPicture; readonly survey: Survey; readonly centre: Vec3 }
interface PatchCell extends RegionCell { readonly patch: Survey['patches'][number] }
interface FieldCell extends PatchCell { readonly field: FieldBoundary; readonly points: readonly Vec3[] }

function atGround({ picture: { ground }, survey }: Pick<RegionCell, 'picture' | 'survey'>, point: LocalPoint2, cellM: number): Answer<Vec3> {
  const direction: Vec3 = [...localToSphereDir(survey.region.centre, ...point, ground.radiusM)];
  const read = ground.at({ direction, cellM });
  return read.ok ? succeeded(scale(direction, ground.radiusM + read.value.figureRiseM + read.value.reliefM)) : read;
}

function sizeOf(cell: RegionCell, eye: Eye, radiusM: number, errorM: number): Extent {
  return { distanceM: distanceToPointM(eyeInBodyFrame(eye, cell.picture.frame), cell.centre), radiusM, errorM };
}

function coverColour(pastureShare: number) {
  return [0, 8, 16].reduce((colour, shift) => {
    const arable = SETTLEMENT_COLOURS.squareFill >>> shift & 255, pasture = SETTLEMENT_COLOURS.marketFill >>> shift & 255;
    return colour | Math.round(arable + (pasture - arable) * pastureShare) << shift;
  }, 0xff000000) >>> 0;
}

function mark(cell: RegionCell, cover: Pick<Survey, 'planAreaM2' | 'pastureAreaM2'>, out: FlatScene) {
  const colour = cell.picture.abandoned ? SETTLEMENT_COLOURS.ruinMark : coverColour(cover.pastureAreaM2 / cover.planAreaM2);
  out.mark(out.space(cell.picture.frame), ...cell.centre, colour, 0, 0, Shape.disc, 2 * Math.sqrt(cover.planAreaM2 / PI));
}

export function farmLevels(at: (parent: Cell, eye: Eye) => readonly FarmPicture[], report: (address: string, fault: AnswerFault) => void) {
  const region: WorldLevel<RegionCell> = {
    *here(parent, eye) {
      for (const picture of at(parent, eye)) for (const survey of picture.surveys) {
        const { address, spanM } = survey.region;
        const centre = atGround({ picture, survey }, survey.centreM, spanM);
        if (!centre.ok) { report(address, centre.error); continue; }
        yield { picture, survey, address, centre: centre.value };
      }
    },
    size: (cell, eye) => sizeOf(cell, eye, cell.survey.region.spanM, cell.survey.region.spanM),
    children: () => ['farmland/patch'],
    flat: (cell, _eye, out) => mark(cell, cell.survey, out),
  };
  const patch: WorldLevel<PatchCell, RegionCell> = {
    here(cell) {
      const ready: PatchCell[] = [];
      for (const patch of cell.survey.patches) {
        const { address } = patch.cell;
        const centre = atGround(cell, patch.centreM, cell.survey.region.cellM);
        if (!centre.ok) { report(address, centre.error); return []; }
        ready.push({ ...cell, patch, address, centre: centre.value });
      }
      return ready;
    },
    size: (cell, eye) => sizeOf(cell, eye, cell.survey.region.cellM, cell.survey.region.cellM),
    children: () => ['farmland/field'],
    flat: (cell, _eye, out) => mark(cell, cell.patch, out),
  };
  const field: WorldLevel<FieldCell, PatchCell> = {
    here(cell) {
      const ready: FieldCell[] = [];
      for (const field of cell.patch.cell.fields) {
        const points: Vec3[] = [], spacingM = Math.sqrt(field.planAreaM2);
        const centre = atGround(cell, field.centreM, spacingM);
        if (!centre.ok) { report(field.address, centre.error); return []; }
        for (const corner of field.ringM) {
          const point = atGround(cell, corner, spacingM);
          if (!point.ok) { report(field.address, point.error); return []; }
          points.push(point.value);
        }
        ready.push({ ...cell, field, address: field.address, points, centre: centre.value });
      }
      return ready;
    },
    size(cell, eye) {
      const radiusM = Math.max(...cell.points.map(point => magnitude(sub(point, cell.centre))));
      return sizeOf(cell, eye, radiusM, 0);
    },
    children: () => [],
    flat(cell, _eye, out) {
      const { field, picture, points } = cell;
      const frame = out.space(picture.frame);
      const colour = picture.abandoned ? SETTLEMENT_COLOURS.ruinMark
        : field.pattern === 'pasture' ? SETTLEMENT_COLOURS.marketFill : SETTLEMENT_COLOURS.squareFill;
      for (let i = 0; i < points.length; i++) out.line(frame, points[i]!, points[(i + 1) % points.length]!, colour);
    },
  };
  return { 'farmland/region': region, 'farmland/patch': patch, 'farmland/field': field };
}
