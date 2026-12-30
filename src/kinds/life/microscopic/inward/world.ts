import { convert, PC_PER_KM, type Frame, type Vec3 } from '../../../../core/physics/frames/coordinates';
import { magnitude, sub } from '../../../../core/math/vec';
import { Shape, type FlatPoint, type FlatScene, type MarkShape } from '../../../../engine/render/debug-picture/scene';
import type { BareRequest } from '../../../../engine/render/frame/choice';
import type { OpenWorld, WorldHost } from '../../../../engine/render/level/open-world';
import type { Cell, Eye, WorldLevel } from '../../../../engine/render/level/world';
import { placeParts } from '../../../../universe/address/place-key';
import type { InwardChild, InwardStepReading, InwardSubject } from '../gives';
import { inwardFrameChain, seedForInward } from './address';
import { buildInwardProfile, defaultStuffIdForSubject, resolveStuff, subjectFromThingId, type InwardProfile } from './chemistry';
import { childrenOf, explainInwardStep, stepAt } from './ladder';

const VIEW = 'inward/ladder';
const OPEN_DISTANCE_M = 0.5;
const PC_PER_M = PC_PER_KM / 1000;
const DEFAULT_TEMP_K = 288;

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

interface FramedParent extends Cell {
  readonly frame?: Frame;
}

function subjectOfAddress(address: string): InwardSubject {
  const parts = placeParts(address);
  if (parts.ok && parts.value.thing) {
    return subjectFromThingId(parts.value.thing) ?? 'rock';
  }
  return 'rock';
}

function profileForCell(host: WorldHost, address: string): InwardProfile | null {
  const subject = subjectOfAddress(address);
  if (subject === 'alien' && !(host.how.imagined > 0)) return null;
  const stuffId = defaultStuffIdForSubject(subject);
  const stuff = resolveStuff(stuffId, address);
  if (!stuff.ok) return null;
  return buildInwardProfile({
    address,
    seed: seedForInward(host.seed, address),
    subject,
    stuffId,
    stuff: stuff.value,
    temperatureK: DEFAULT_TEMP_K,
    cause: `world tree inward ladder for ${subject} (${stuffId})`,
  });
}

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

export function inwardWorld(host: WorldHost): OpenWorld {
  const held = new Map<string, InwardStepReading>();
  let overlayActive = false;

  const level: WorldLevel<InwardCell, FramedParent> = {
    *here(parent, eye: Eye) {
      const parentFrame = parent.frame ?? eye.at.frame;
      const eyeInParent = convert(eye.at, parentFrame);
      const metresPerUnit = parentFrame.unitPc / PC_PER_M;
      const anchorM: Vec3 = [0, 0, 0];
      const distanceM = magnitude(sub(eyeInParent.offset, anchorM)) * metresPerUnit;
      if (!overlayActive && !(distanceM > 0 && distanceM <= OPEN_DISTANCE_M)) return;

      const profile = profileForCell(host, parent.address);
      if (!profile) return;
      const sizeM = Math.max(1e-15, Math.min(0.2, distanceM > 0 ? distanceM * 0.5 : 1e-6));
      const reading = stepAt(profile, sizeM, eye.time);
      if (!reading.ok) return;
      const kidsRes = childrenOf(profile, parent.address, eye.time);
      const kids = kidsRes.ok ? kidsRes.value : [];
      const localFrame = inwardFrameChain(parentFrame, profile.address, [{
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
