import { count, finite, positive, vector } from './effect-numbers.mjs';

const share = value => finite(value) && value >= 0 && value <= 1;
const ms = value => finite(value) && value >= 0;
const passNames = passes => Array.isArray(passes) && passes.includes('light') && passes.includes('expose');

export const diagnosticEffects = {
  'first-bad': (d, { args }) => d?.view === args[2] && d.check === args.slice(3).join(' ') &&
    /^[0-9a-f]{40}$/.test(d.found) && d.asked === d.log?.length &&
    d.log.some(row => row.is === 'good') &&
    d.log.some(row => d.found.startsWith(row.commit) && row.is === 'bad' && row.says === d.says) &&
    'first failing commit ' + d.found,
  capture: d => positive(d?.bytes) && passNames(d.passes) && count(d.late) &&
    typeof d.folder === 'string' && d.folder.length > 0 && d.next === 'replay ' + d.folder &&
    d.bytes + ' bytes of light and exposure inputs',
  replay: (d, { args }) => args.length === 3 && d?.x === Number(args[1]) && d.y === Number(args[2]) &&
    [d.replayed, d.captured?.ray, d.captured?.resolved].every(ray => vector(ray?.lightWm2Sr) && vector(ray.through)) &&
    'replayed the captured ray at ' + d.x + ' ' + d.y,
  gate: (d, { args }) => d?.place === args[0] && d.by === 'cut' && d.units?.byMs === 'ms since the place was asked for' &&
    Array.isArray(d.arrivals) && d.arrivals.length === 2 && d.arrivals[0]?.name === 'first' &&
    d.arrivals[1]?.name?.startsWith('again') && d.arrivals.every(a =>
      positive(a.frames) && finite(a.stoodMs) && ms(a.settledMs) &&
      a.whole?.curve?.length && a.whole.curve.every(row => ms(row.atMs) && share(row.share)) &&
      Array.isArray(a.jumps) && a.jumps.every(jump => share(jump.size) && ms(jump.atMs)) &&
      count(a.thrown?.rays) && count(a.thrown.raysSent) && a.thrown.rays <= a.thrown.raysSent &&
      ms(a.thrown.workMs) && ms(a.thrown.thrownMs) && a.thrown.thrownMs <= a.thrown.workMs) &&
    'measured two arrivals at ' + d.place,
  inspect: (d, { args }) => args[0] === 'ground' && args[1] === 'cracks' &&
    positive(d?.summary?.groundPixels) && count(d.summary['cracks judged']) &&
    count(d.summary['rims seen']) && count(d.summary['sky where the ground stands']) &&
    d.summary.groundPixels <= d.widthPx * d.heightPx && Array.isArray(d.worst) &&
    d.worst.length <= Number(args[args.indexOf('--most') + 1]) && d.worst.every(fault =>
      fault.of === 'crack' && count(fault.x) && fault.x < d.widthPx && count(fault.y) && fault.y < d.heightPx) &&
    d.summary.groundPixels + ' ground pixels inspected for cracks',
  'world-view': (d, { args }) => args[0] === 'depth' && typeof d?.showCauses === 'boolean' && d.depthBar === Number(args[1]) &&
    'the giant is drawn at ' + d.depthBar + ' bar',
  known: d => Array.isArray(d?.faults) && d.faults[0]?.id === 'wind-at-its-cap' &&
    d.faults[0].cause && d.faults[0].mend && d.faults[0].checks?.includes('at a cap') &&
    d.faults[0].tests?.length && 'sea foam traced to capped winds',
  timeline: (d, { timeline }) => d?.started === true && /^go .* then timeline$/.test(d.next ?? '') &&
    ms(timeline?.sinceMs) && timeline.units?.waitedMs === 'ms' && Array.isArray(timeline.chain) &&
    Array.isArray(timeline.waits) && Array.isArray(timeline.rows) && 'started the arrival timeline',
};
