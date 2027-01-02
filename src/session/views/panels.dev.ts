import type { BareRenderer } from '../../engine/render/frame/render.gpu';
import { kinds } from '../../engine/render/debug-picture/draws';
import { chipMemoryPanel } from '../../engine/render/memory/view.dev';
import type { Panel, PanelName, PanelRow } from '../../engine/render/views/view-forms.dev';
import { seconds, type Moment } from '../../universe/time/clock';

export type { Panel, PanelRow };
export interface Beat { atS: number; gapMs: number; parts: Readonly<Record<string, number>> }

const ms = (label: string, value: number, note?: string): PanelRow => ({ label, value, unit: 'ms', ...note && { note } });
const largest = (rows: PanelRow[]) => rows.sort((a, b) => b.value - a.value);

export function beatOf(flat: BareRenderer, gapMs: number, atS: number): Beat {
  const { numbers: n, host: { stats, time } } = flat, reading = flat.answer?.reading;
  return { atS, gapMs, parts: {
    'steering and the ground under the feet': n.prepareMs, 'taking the answer of the worker': n.receiveMs, 'asking the worker': n.chooseMs - (reading?.ms.place ?? 0) - (reading?.ms.draw ?? 0),
    'views of the spaces': stats.viewMs, 'sending rows to the chip': stats.uploadMs, 'handing in the commands': stats.submitMs, 'drawing on the chip': time?.ms ?? 0,
  } };
}
// source: OURS, a gap half as long again as the middle one is seen as a hitch
const SPIKE = 1.5;
export function spikes(beats: readonly Beat[]) {
  const gaps = beats.map(b => b.gapMs).sort((a, b) => a - b), middleMs = gaps[gaps.length >> 1] ?? 0;
  const long = beats.filter(b => b.gapMs > SPIKE * middleMs).map(beat => {
    const [cause, spentMs] = Object.entries(beat.parts).reduce((a, b) => b[1] > a[1] ? b : a);
    const known = spentMs > (beat.gapMs - middleMs) / 2;
    return { ...beat, cause: known ? cause : 'not said by any step: the browser, the screen or another program', spentMs };
  });
  return { middleMs, long: long.sort((a, b) => b.gapMs - a.gapMs) };
}

function passes(flat: BareRenderer): Panel {
  const { numbers: n, host } = flat, { stats, time, webMarks } = host, reading = flat.answer?.reading;
  const bytes = (value: number) => `${value} bytes`;
  return { rows: [
    ...reading ? [ms('worker: ask what is there', reading.ms.ask, `${reading.asked} asked`), ms('worker: choose', reading.ms.choose),
      ms('worker: make the rows', reading.ms.make, bytes(reading.bytes))] : [],
    ms('worker: whole answer', n.workerMs), ms('page: take the answer', n.receiveMs), ms('page: prepare', n.prepareMs),
    ms('page: views of the spaces', stats.viewMs), ms('page: send rows', stats.uploadMs, bytes(stats.written)), ms('page: commands', stats.submitMs),
    ...time?.ms != null ? [ms('chip: draw', time.ms, `${stats.triangles} triangles, ${stats.lines} lines, ${stats.marks} marks, ${stats.letters} letters`)] : [],
    { label: 'chip: marks of the web', value: webMarks.count, unit: 'marks', note: bytes(webMarks.bytes) },
  ], ...time?.ms == null && { note: 'This device tells no time on the chip' } };
}
function time(flat: BareRenderer): Panel {
  const { time: chip, webMarks } = flat.host;
  if (!chip?.eachMs.length) return { rows: [], note: 'This device tells no time on the chip' };
  return { rows: chip.eachMs.map((value, i) => ms('Pass ' + (i + 1), value, i < webMarks.passCount ? 'marks of the web' + (i ? '' : ', surfaces and lines first') : 'surfaces, lines, marks and letters')),
    note: 'Per pass. No chip tells the time of a tile' };
}
function writes({ host }: BareRenderer): Panel {
  const names = [...kinds.map(k => k[0]), 'Views of the spaces'];
  return { rows: names.map((label, i) => ({ label, value: host.writtenBy[i]!, unit: 'bytes', note: `${host.againBy[i]!} again to the same place` })) };
}
function dropped({ answer }: BareRenderer): Panel {
  return { rows: [{ label: 'Cells over the room of 8,192', value: answer?.reading.over ?? 0, unit: 'cells', note: 'their parent stands for them' }] };
}
function memory(flat: BareRenderer): Panel {
  if (!flat.memory) return { rows: [], note: 'Counting' };
  return { rows: largest(Object.entries(flat.memory).filter(([, value]) => value > 0).map(([label, value]) => ({ label, value, unit: 'bytes' }))) };
}
function waits({ answer }: BareRenderer): Panel {
  const kinds = new Map<string, number>(), late = answer?.reading.late ?? [], asked = answer?.asked ?? [];
  for (const name of late) { const key = name.split(/[ /]/)[0]!; kinds.set(key, (kinds.get(key) ?? 0) + 1); }
  const makers = new Map<string, { value: number; running: number; errorPx: number; why: Set<string> }>();
  for (const { source, job, state, why, errorPx } of asked) {
    const key = source + ': ' + job, row = makers.get(key) ?? { value: 0, running: 0, errorPx: 0, why: new Set<string>() };
    row.value++; row.running += Number(state === 'running'); row.errorPx = Math.max(row.errorPx, errorPx); row.why.add(why);
    makers.set(key, row);
  }
  return { rows: [
    ...Array.from(kinds, ([label, value]) => ({ label: 'lacks ' + label, value, unit: 'things', note: late.filter(l => l.startsWith(label)).slice(0, 2).join(', ') })),
    ...largest(Array.from(makers, ([label, { value, running, errorPx, why }]) => ({ label: 'maker ' + label, value, unit: 'jobs', note: `${running} at work, up to ${Number(errorPx.toPrecision(2))} px off without it, for: ${[...why].join(', ')}` }))),
  ], ...!late.length && !asked.length && { note: 'Nothing waits' } };
}
function failing({ answer }: BareRenderer): Panel {
  const faults = answer?.reading.faults ?? [];
  return { rows: faults.map(label => ({ label, value: 1, unit: 'fault' })), ...!faults.length && { note: 'Nothing fails' } };
}
function lag(beats: readonly Beat[]): Panel {
  const { middleMs, long } = spikes(beats), nowS = beats.at(-1)?.atS ?? 0;
  return { line: beats.map(b => b.gapMs), rows: long.slice(0, 12).map(b => ms(`${(nowS - b.atS).toFixed(1)} s ago`, b.gapMs, `${b.cause}, ${b.spentMs.toFixed(1)} ms`)),
    note: `${beats.length} pictures, the middle gap ${middleMs.toFixed(1)} ms, ${long.length} long ones` };
}
function clock({ answer, numbers }: BareRenderer, now: Moment): Panel {
  const shown = answer?.reading.eye.time;
  return { rows: [{ label: 'Clock of the universe', value: seconds(now), unit: 's' }, ...shown === undefined ? [] : [
    { label: 'Date of the picture', value: seconds(shown), unit: 's' }, { label: 'The picture is behind by', value: seconds(now - shown), unit: 's' }]],
    note: `${numbers.replies} answers to ${numbers.requests} questions` };
}

export function panelOf(name: PanelName, flat: BareRenderer, now: Moment, beats: readonly Beat[]): Panel {
  switch (name) {
    case 'passes': return passes(flat);
    case 'time': return time(flat);
    case 'writes': return writes(flat);
    case 'dropped': return dropped(flat);
    case 'memory': return memory(flat);
    case 'waits': return waits(flat);
    case 'failing': return failing(flat);
    case 'lag': return lag(beats);
    case 'clock': return clock(flat, now);
    case 'chip-owners': return chipMemoryPanel('owners');
    case 'chip-leaks': return chipMemoryPanel('leaks');
  }
}
