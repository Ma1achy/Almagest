import { convert, PC_PER_KM, type Frame, type Vec3 } from '../../../../core/physics/frames/coordinates';
import { cross, dot, magnitude, scale, sub, unitOr } from '../../../../core/math/vec';
import { Shape, type FlatPoint, type FlatScene, type MarkShape } from '../../../../engine/render/debug-picture/scene';
import type { GroundSamples } from '../../../../engine/render/matter/gives';
import type { BareRequest } from '../../../../engine/render/frame/choice';
import type { OpenWorld, WorldHost } from '../../../../engine/render/level/open-world';
import type { Cell, Eye, WorldLevel } from '../../../../engine/render/level/world';
import { placeParts, type TileAt } from '../../../../universe/address/place-key';
import { readFace, Readings } from '../../../../universe/address/readings';
import { SECOND } from '../../../../universe/time/clock';
import type { Inward, InwardChild, InwardStepReading } from '../gives';
import { inwardFrameChain } from './address';
import { explainInwardStep } from './ladder';

const VIEW = 'inward/ladder';
const OPEN_DISTANCE_M = 0.5;
const PC_PER_M = PC_PER_KM / 1000;
// source: ESTIMATE, what a thing is made of does not change within a minute
const LASTS = 60n * SECOND;

const STEP_COLOUR: Readonly<Record<InwardStepReading['step'], number>> = {
  grain: 0xffd2a679,
  cell: 0xff5ec27a,
  fibre: 0xff70c8d8,
  molecule: 0xff6da3ff,
  atom: 0xffe88cff,
  nucleus: 0xffff6a6a,
};

interface InwardCell extends Cell {
  readonly frame: Frame;
  readonly anchorM: Vec3;
  readonly distanceM: number;
  readonly reading: InwardStepReading;
  readonly kids: readonly InwardChild[];
}

interface Sheet { readonly groundM: readonly Vec3[]; readonly pointsM: readonly Vec3[] }
interface FramedParent extends Cell {
  readonly frame?: Frame;
  // source: session/bodies.ts PatchCell and waters/world.ts, a cell of the ground gives the name of its tile here and a cell of the water the tile itself
  readonly tile?: Sheet | TileAt;
  readonly patch?: { readonly distanceM: number; readonly radiusM: number };
}
const sheetOf = ({ tile }: Pick<FramedParent, 'tile'>): Sheet | undefined => tile && 'pointsM' in tile ? tile : undefined;

export const structureShape = {
  atom: Shape.disc,
  cell: Shape.disc,
  crystal: Shape.square,
  fibre: Shape.disc,
  grain: Shape.square,
  microbe: Shape.disc,
  molecule: Shape.diamond,
  nucleus: Shape.cross,
  organelle: Shape.disc,
  pebble: Shape.square,
} satisfies Record<InwardChild['structure'], MarkShape>;

function drawInwardSchematic(out: FlatScene, cell: InwardCell): void {
  const { frame, reading, kids } = cell;
  const row = out.space(frame);
  const colour = STEP_COLOUR[reading.step];
  const metresPerUnit = frame.unitPc / PC_PER_M;
  const invScale = metresPerUnit > 0 ? 1 / metresPerUnit : 1;

  const points: FlatPoint[] = [];
  for (const child of kids) {
    const px = (child.positionM[0] + child.motion.displacementM[0]) * invScale;
    const py = (child.positionM[1] + child.motion.displacementM[1]) * invScale;
    const pz = (child.positionM[2] + child.motion.displacementM[2]) * invScale;
    points.push([px, py, pz]);
    out.mark(row, px, py, pz, colour, 6, 2, structureShape[child.structure], child.sizeM);
  }
  for (let i = 1; i < points.length; i++) {
    out.line(row, points[i - 1]!, points[i]!, colour);
  }
  out.mark(row, 0, 0, 0, colour, 8, 2, Shape.cross, reading.sizeM);
}

export function pointUnder({ pointsM }: Pick<GroundSamples, 'pointsM'>, up: Vec3): Vec3 | undefined {
  const row = Math.round(Math.sqrt(pointsM.length)), at = (x: number, y: number) => pointsM[y * row + x]!;
  for (let y = 0; y + 1 < row; y++) for (let x = 0; x + 1 < row; x++) {
    for (const [a, b, c] of [[at(x, y), at(x + 1, y), at(x, y + 1)], [at(x + 1, y), at(x + 1, y + 1), at(x, y + 1)]] as const) {
      const normal = cross(sub(b, a), sub(c, a)), along = dot(normal, up);
      if (along === 0 || dot(a, up) <= 0) continue;
      const p = scale(up, dot(normal, a) / along);
      const inside = [[a, b], [b, c], [c, a]].map(([from, to]) => dot(cross(sub(to!, from!), sub(p, from!)), normal));
      if (inside.every(side => side >= -1e-9 * dot(normal, normal))) return p;
    }
  }
  return undefined;
}

export function anchorOf(parent: Pick<FramedParent, 'tile' | 'picturePage'>, eyeM: Vec3): Vec3 | undefined {
  const up = unitOr(eyeM, [0, 0, 1]);
  const sheet = sheetOf(parent);
  if (sheet) {
    const surface = pointUnder(sheet, up), bed = pointUnder({ pointsM: sheet.groundM }, up);
    return surface && bed && magnitude(surface) > magnitude(bed) ? surface : undefined;
  }
  if (!parent.picturePage) return [0, 0, 0];
  const page = parent.picturePage();
  return page && pointUnder(page, up);
}

export function inwardWorld(host: WorldHost): OpenWorld {
  const held = new Map<string, InwardStepReading>();
  let overlayActive = false;
  const readings = new Readings<Inward>({ face: 'inward', lasts: LASTS, wake: () => host.wake(), read: (asked, watch) => readFace(host.take('inward'), asked, watch) });

  const level: WorldLevel<InwardCell, FramedParent> = {
    *here(parent, eye: Eye) {
      if (!overlayActive && parent.patch && parent.patch.distanceM - parent.patch.radiusM > OPEN_DISTANCE_M) return;
      const parentFrame = parent.frame ?? eye.at.frame;
      const eyeInParent = convert(eye.at, parentFrame);
      const metresPerUnit = parentFrame.unitPc / PC_PER_M;
      const eyeM = scale(eyeInParent.offset, metresPerUnit), anchorM = anchorOf(parent, eyeM);
      if (!anchorM) return;
      const distanceM = magnitude(sub(eyeM, anchorM));
      if (!overlayActive && !(distanceM > 0 && distanceM <= OPEN_DISTANCE_M)) return;

      const place = sheetOf(parent) ? parent.address : parent.pictureKey ?? parent.address, parts = placeParts(place);
      if (!parts.ok || !parts.value.body) return;
      const inward = readings.at({ address: place, moment: eye.time });
      if (!inward?.ok) return;
      const sizeM = Math.max(1e-15, Math.min(0.2, distanceM > 0 ? distanceM * 0.5 : 1e-6));
      const reading = inward.value.step(sizeM);
      if (!reading.ok) return;
      const kidsRes = inward.value.children(reading.value.address);
      const kids = kidsRes.ok ? kidsRes.value : [];
      const localFrame = inwardFrameChain(parentFrame, place, [{
        segment: { step: reading.value.step, index: 0 },
        offsetM: anchorM,
        sizeM: reading.value.sizeM,
      }]);
      held.set(reading.value.address, reading.value);
      yield {
        address: reading.value.address,
        frame: localFrame,
        anchorM,
        distanceM: Math.max(distanceM, reading.value.sizeM),
        reading: reading.value,
        kids,
      };
    },
    size(item) {
      return {
        distanceM: item.distanceM,
        radiusM: item.reading.sizeM * 0.5,
        errorM: item.reading.errorM,
      };
    },
    children: () => [],
    flat(item, _eye, out) {
      drawInwardSchematic(out, item);
    },
  };

  return {
    roots: ['inward'],
    begin(request: BareRequest) {
      overlayActive = request.debug.system === VIEW;
      readings.begin();
    },
    levels(): Readonly<Record<string, WorldLevel<Cell>>> {
      return { inward: level as WorldLevel<Cell> };
    },
    about(key: string) {
      const found = held.get(key);
      return found ? { ...found, explanation: explainInwardStep(found) } : undefined;
    },
    drawView(_out: FlatScene, view: string) {
      overlayActive = view === 'ladder';
    },
  };
}
