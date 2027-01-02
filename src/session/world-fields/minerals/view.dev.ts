import { PC_PER_KM } from '../../../core/physics/frames/coordinates';
import { flatPanel, type PanelLine } from '../../../engine/render/debug-picture/cells';
import { Shape } from '../../../engine/render/debug-picture/scene';
import { bodyFrameOf } from '../../../engine/render/level/eye-spot';
import type { OpenWorld, WorldHost } from '../../../engine/render/level/open-world';
import type { Minerals } from '../../../makers/land/minerals/gives';
import type { PlaceMatterRecord } from '../../../makers/land/minerals/place';
import type { OreKind } from '../../../makers/land/minerals/soil-ores';
import type { Answer } from '../../../universe/address/faces';
import { bodyKeyOf } from '../../../universe/address/place-key';
import { readFace, Readings } from '../../../universe/address/readings';
import { SECOND } from '../../../universe/time/clock';
import { sayFault } from '../../plug/register';

const SAMPLE_POINTS: readonly (readonly [label: string, direction: readonly [number, number, number]])[] = [
  ['N pole', [0, 0, 1]],
  ['S pole', [0, 0, -1]],
  ['Eq 0', [1, 0, 0]],
  ['Eq 90', [0, 1, 0]],
  ['Eq 180', [-1, 0, 0]],
  ['Eq 270', [0, -1, 0]],
  ['Mid N 45', [0.5, 0.5, 0.70710678]],
  ['Mid N 135', [-0.5, 0.5, 0.70710678]],
  ['Mid N 225', [-0.5, -0.5, 0.70710678]],
  ['Mid N 315', [0.5, -0.5, 0.70710678]],
  ['Mid S 45', [0.5, 0.5, -0.70710678]],
  ['Mid S 225', [-0.5, -0.5, -0.70710678]],
];

const ORE_ABGR: Record<OreKind, number> = {
  none: 0xff808080,
  'iron-oxide': 0xff3058d8,
  titanium: 0xffd0c090,
  'nickel-iron': 0xffb8b8c8,
  sulphide: 0xff40d0e0,
  sulphur: 0xff40f0f0,
  'evaporite-salt': 0xfff0f0f0,
  'diamond-carbide': 0xffffe880,
  graphite: 0xff606070,
  radiogenic: 0xff50ff60,
  phosphate: 0xff80d070,
};

function ironColour(share: number): number {
  const clamped = Math.max(0, Math.min(1, share * 4));
  const red = Math.round(70 + 185 * clamped);
  const green = Math.round(90 + 80 * (1 - Math.abs(clamped - 0.5) * 2));
  const blue = Math.round(140 * (1 - clamped) + 30);
  return (0xff000000 | (blue << 16) | (green << 8) | red) >>> 0;
}

function rockColour(rockId: string): number {
  let hash = 2166136261;
  for (let i = 0; i < rockId.length; i++) {
    hash ^= rockId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const red = 90 + (hash & 0x7f);
  const green = 90 + ((hash >>> 8) & 0x7f);
  const blue = 90 + ((hash >>> 16) & 0x7f);
  return (0xff000000 | (blue << 16) | (green << 8) | red) >>> 0;
}

export function mineralsView(host: WorldHost): OpenWorld {
  const readings = new Readings<Minerals>({
    face: 'minerals',
    lasts: 60n * SECOND,
    wake: () => host.wake(),
    read: (asked, watch) => readFace(host.take('minerals'), asked, watch),
  });
  let currentAddress: string | undefined;
  let currentReading: Answer<Minerals> | undefined;
  let sampleFaults: string[] = [];

  return {
    roots: [],
    levels: () => ({}),
    begin(request) {
      readings.begin();
      sampleFaults = [];
      const active = request.debug.system?.startsWith('minerals/');
      currentAddress = active ? bodyKeyOf(request.address) : undefined;
      currentReading = currentAddress ? readings.at({ address: currentAddress, moment: request.time }) : undefined;
    },
    get late() { return readings.late; },
    get faults() {
      return [...readings.faults.map(([address, fault]) => `${address} ${sayFault(fault)}`), ...sampleFaults];
    },
    drawView(out, view, request) {
      if (view !== 'iron' && view !== 'ores' && view !== 'rock') return;
      const { width, height } = request.camera;
      const address = currentAddress ?? bodyKeyOf(request.address);
      if (!address) {
        flatPanel(out, width, height, [{ text: `Minerals (${view}): move to a world to inspect surface composition`, colour: 0xff80d8ff }]);
        return;
      }
      const reading = currentAddress === address && currentReading ? currentReading : readings.at({ address, moment: request.time });
      if (!reading) {
        flatPanel(out, width, height, [{ text: `Minerals (${view}): reading ${address}...`, colour: 0xff80d8ff }]);
        return;
      }
      if (!reading.ok) {
        flatPanel(out, width, height, [{ text: `Minerals (${view}): ${sayFault(reading.error)}`, colour: 0xff4040ff }]);
        return;
      }
      const world = reading.value;
      const cellM = Math.max(50e3, world.radiusM / 12);
      const samples: { readonly label: string; readonly direction: readonly [number, number, number]; readonly place: PlaceMatterRecord }[] = [];
      const failedSamples: string[] = [];
      for (const [label, direction] of SAMPLE_POINTS) {
        const sampled = world.at({ direction: [direction[0], direction[1], direction[2]], cellM });
        if (sampled.ok) samples.push({ label, direction, place: sampled.value });
        else failedSamples.push(`${label}: ${sayFault(sampled.error)}`);
      }
      sampleFaults = failedSamples.map(entry => `${address} ${entry}`);
      const frameResult = bodyFrameOf(request.frames.known, address);
      if (!frameResult.ok) sampleFaults.push(`${address} ${frameResult.error.message}`);
      const frame = frameResult.ok ? frameResult.value : undefined;
      const frameSpace = frame ? out.space(frame) : undefined;
      const radiusUnits = frame ? world.radiusM / (frame.unitPc * 1000 / PC_PER_KM) : 0;
      const lines: PanelLine[] = [];
      if (!samples.length) {
        flatPanel(out, width, height, [
          { text: `Minerals (${view}): all ${SAMPLE_POINTS.length} surface samples failed for ${address}`, colour: 0xff4040ff },
          ...failedSamples.slice(0, 4).map(text => ({ text, colour: 0xff4080ff })),
        ]);
        return;
      }

      if (view === 'iron') {
        const shares = samples.map(sample => sample.place.elements.Fe ?? 0);
        const minShare = Math.min(...shares);
        const maxShare = Math.max(...shares);
        const meanShare = shares.reduce((sum, value) => sum + value, 0) / shares.length;
        const oxideCount = samples.filter(sample => sample.place.ores.deposits.some(deposit => deposit.kind === 'iron-oxide')).length;
        lines.push({ text: `Iron mass share   ${address}   regime ${world.profile.regime}`, colour: 0xff60a8ff });
        lines.push({ text: `Mean ${(meanShare * 100).toFixed(2)}%   Range ${(minShare * 100).toFixed(2)}-${(maxShare * 100).toFixed(2)}%   Iron-oxide belts ${oxideCount}/${samples.length}` });
        for (const sample of samples) {
          const share = sample.place.elements.Fe ?? 0;
          const colour = ironColour(share);
          if (frameSpace !== undefined) {
            out.mark(frameSpace, sample.direction[0] * radiusUnits, sample.direction[1] * radiusUnits, sample.direction[2] * radiusUnits, colour, 8, 2, Shape.pin);
          }
        }
        for (const sample of samples.slice(0, 6)) {
          const share = sample.place.elements.Fe ?? 0;
          const oxide = sample.place.ores.deposits.find(deposit => deposit.kind === 'iron-oxide');
          lines.push({
            text: `${sample.label.padEnd(9)} Fe ${(share * 100).toFixed(2)}%   ${oxide ? `oxide ${(oxide.gradeShare * 100).toFixed(1)}%` : sample.place.rock}`,
            colour: ironColour(share),
          });
        }
      } else if (view === 'ores') {
        const counts = new Map<OreKind, { count: number; maxGrade: number }>();
        for (const sample of samples) {
          const kind = sample.place.ores.primaryKind;
          const entry = counts.get(kind) ?? { count: 0, maxGrade: 0 };
          entry.count++;
          entry.maxGrade = Math.max(entry.maxGrade, sample.place.ores.gradeShare);
          counts.set(kind, entry);
          if (frameSpace !== undefined) {
            out.mark(frameSpace, sample.direction[0] * radiusUnits, sample.direction[1] * radiusUnits, sample.direction[2] * radiusUnits, ORE_ABGR[kind], 8, 2, Shape.pin);
          }
        }
        lines.push({ text: `Dominant ores   ${address}   ${samples.length} sites`, colour: 0xff40d0ff });
        for (const [kind, info] of [...counts.entries()].sort((a, b) => b[1].maxGrade - a[1].maxGrade || b[1].count - a[1].count)) {
          lines.push({ text: `${kind.padEnd(16)} ${info.count}/${samples.length} sites   peak grade ${(info.maxGrade * 100).toFixed(1)}%`, colour: ORE_ABGR[kind] });
        }
      } else {
        const rocks = new Map<string, { count: number; id: string; sample: PlaceMatterRecord }>();
        for (const sample of samples) {
          const entry = rocks.get(sample.place.rock) ?? { count: 0, id: sample.place.rockId, sample: sample.place };
          entry.count++;
          rocks.set(sample.place.rock, entry);
          if (frameSpace !== undefined) {
            out.mark(frameSpace, sample.direction[0] * radiusUnits, sample.direction[1] * radiusUnits, sample.direction[2] * radiusUnits, rockColour(sample.place.rockId), 8, 2, Shape.pin);
          }
        }
        lines.push({ text: `Primary rock lithology   ${address}   ${world.profile.regime}`, colour: 0xffb0e0ff });
        for (const [rock, info] of [...rocks.entries()].sort((a, b) => b[1].count - a[1].count)) {
          lines.push({
            text: `${rock}   ${info.count}/${samples.length} sites   density ${Math.round(info.sample.properties.densityKgM3)} kg/m3   Mohs ${info.sample.properties.mohs.toFixed(1)}`,
            colour: rockColour(info.id),
          });
        }
      }
      if (failedSamples.length) {
        lines.push({ text: `${failedSamples.length}/${SAMPLE_POINTS.length} sample points failed (${failedSamples[0]})`, colour: 0xff4080ff });
      }
      flatPanel(out, width, height, lines);
    },
  };
}
