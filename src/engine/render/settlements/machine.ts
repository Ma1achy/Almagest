import type { Frame } from '../../../core/physics/frames/coordinates';
import type { Machine, MachinePlacement } from '../../../makers/built/made/gives';
import { holdsWorkshop, machineAtParent } from '../../../makers/built/made/sites';
import type { Answer } from '../../../universe/address/faces';
import type { OpenWorld, WorldHost } from '../level/open-world';
import type { Cell, WorldLevel } from '../level/world';
import { answerWords } from '../../simulate/settlements/face-fault';
import { addressedVisits, bodyFaceFault } from './at-body';
import { localPointToBody3, makeBodyTangentFrame } from './draw';
import { drawLaid } from './laid';
import type { PlotCell } from './building';
import type { PeopleTownCell } from './levels';
import { distanceToPointM, eyeInBodyFrame } from './region';

const MACHINES = 'machines/installed';
type Parent = PeopleTownCell | PlotCell;
interface Installed extends Cell {
  readonly machine: Machine;
  readonly placement: MachinePlacement;
  readonly bodyFrame: Frame;
}

function* parentsOf(parent: Parent) {
  if ('town' in parent) {
    for (const work of parent.town.works) if (work.kind === 'water-mill') yield work.id;
  } else if (holdsWorkshop(parent.plot.use)) yield parent.address;
}

export async function openInstalledMachines(host: WorldHost): Promise<OpenWorld> {
  const found = await host.take('machines');
  if (!found.ok) return bodyFaceFault(found.error);
  const face = found.value;
  const visits = addressedVisits(host, {
    moved: face.moved?.bind(face),
    async of(asked): Promise<Answer<Machine>> {
      const factory = await face.of(asked);
      return factory.ok ? factory.value.one(asked.address) : factory;
    },
  });
  let faults: string[] = [];
  const level: WorldLevel<Installed, Parent> = {
    *here(parent, eye) {
      for (const parentAddress of parentsOf(parent)) {
        const address = machineAtParent(parentAddress);
        if (!address.ok) {
          faults.push(parentAddress + ' ' + answerWords(address.error));
          continue;
        }
        const reading = visits.at({ address: address.value, moment: eye.time });
        if (!reading?.ok) continue;
        const placement = reading.value.placement;
        if (!placement) {
          faults.push(address.value + ' Not in yet. The machine needs a fitted support.');
          continue;
        }
        yield { address: address.value, placement, machine: reading.value, bodyFrame: parent.context.bodyFrame };
      }
    },
    size({ placement, bodyFrame }, eye) {
      const { centreDir, radiusM, frame: { originM: [eastM, northM, heightM] }, spanM } = placement;
      const tangent = makeBodyTangentFrame(0, centreDir, radiusM);
      const position = localPointToBody3(tangent, [eastM, northM], heightM);
      return { distanceM: distanceToPointM(eyeInBodyFrame(eye, bodyFrame), position), radiusM: spanM / 2, errorM: 0 };
    },
    children: () => [],
    flat({ address, placement, machine, bodyFrame }, _, scene, radiusPx) {
      const { centreDir, radiusM, spanM, frame } = placement;
      const mesh = machine.at({ direction: centreDir, cellM: spanM / (2 * radiusPx) });
      if (!mesh.ok) {
        faults.push(address + ' ' + answerWords(mesh.error));
        return;
      }
      drawLaid(scene, makeBodyTangentFrame(scene.space(bodyFrame), centreDir, radiusM), frame, mesh.value);
    },
  };
  return {
    roots: [MACHINES],
    levels: () => ({ [MACHINES]: level }),
    begin() { visits.begin(); faults = []; },
    get late() { return visits.late; },
    get faults() { return [...visits.faults, ...faults]; },
  };
}
