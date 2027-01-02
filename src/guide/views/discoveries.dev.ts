import { flatPanel, type PanelLine } from '../../engine/render/debug-picture/cells';
import type { OpenWorld, WorldHost } from '../../engine/render/level/open-world';
import { sayFault, type Answer } from '../../universe/address/faces';
import { WHOLE_UNIVERSE } from '../../universe/address/place-key';
import { readFace, Readings } from '../../universe/address/readings';
import { SECOND } from '../../universe/time/clock';
import type { Guide } from '../gives';

const GOLD_ABGR = 0xff40d4ff;
const DIM_ABGR = 0xff989898;

export function guideView(host: WorldHost): OpenWorld {
  const readings = new Readings<Guide>({
    face: 'guide',
    lasts: 60n * SECOND,
    wake: () => host.wake(),
    read: (asked, watch) => readFace(host.take('guide'), asked, watch),
  });

  let currentAddress: string | undefined;
  let currentReading: Answer<Guide> | undefined;

  return {
    roots: [],
    levels: () => ({}),
    begin(request) {
      readings.begin();
      currentAddress = request.debug.system === 'field-guide/discoveries' ? (request.address || WHOLE_UNIVERSE) : undefined;
      currentReading = currentAddress ? readings.at({ address: currentAddress, moment: request.time }) : undefined;
    },
    get late() { return readings.late; },
    get faults() { return readings.faults.map(([address, fault]) => `${address} ${sayFault(fault)}`); },
    drawView(out, view, request) {
      if (view !== 'discoveries') return;
      const { width, height } = request.camera;
      const address = request.address || WHOLE_UNIVERSE;
      const reading = currentAddress === address && currentReading ? currentReading : readings.at({ address, moment: request.time });
      if (!reading) {
        flatPanel(out, width, height, [{ text: `Field guide sightings: reading ${address}...`, colour: GOLD_ABGR }]);
        return;
      }
      if (!reading.ok) {
        flatPanel(out, width, height, [{ text: `Field guide sightings: ${sayFault(reading.error)}`, colour: 0xff4040ff }]);
        return;
      }
      const entries = reading.value.entries();
      const photographed = entries.filter(entry => entry.found);
      const open = entries.filter(entry => !entry.found);
      const lines: PanelLine[] = [
        { text: `Field guide sightings   ${photographed.length}/${entries.length} photographed   ${address}`, colour: GOLD_ABGR },
      ];
      for (const entry of photographed.slice(0, 8)) {
        lines.push({ text: `[photographed] ${entry.layer}: ${entry.title}`, colour: GOLD_ABGR });
      }
      for (const entry of open.slice(0, 8)) {
        const label = entry.group ? `${entry.layer}/${entry.group}` : entry.layer;
        lines.push({ text: `[open] ${label}   ${entry.hint ?? 'unphotographed sighting'}`, colour: DIM_ABGR });
      }
      if (!entries.length) lines.push({ text: 'No guide entries at this address', colour: DIM_ABGR });
      flatPanel(out, width, height, lines);
    },
  };
}
